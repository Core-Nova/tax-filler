package bg.taxfiller.identity.service

import bg.taxfiller.identity.event.FirmErasureEventRecorder
import bg.taxfiller.identity.model.DataHandover
import bg.taxfiller.identity.model.DeletionStep
import bg.taxfiller.identity.model.FeatureFlags
import bg.taxfiller.identity.model.FirmErasure
import bg.taxfiller.identity.model.FirmErasureCaller
import bg.taxfiller.identity.model.FirmErasureState
import bg.taxfiller.identity.model.FirmErasureTimes
import bg.taxfiller.identity.model.FirmErasureView
import bg.taxfiller.identity.model.FirmRoleRules
import bg.taxfiller.identity.repository.FirmErasureRepository
import bg.taxfiller.identity.repository.FirmPartnerRepository
import bg.taxfiller.identity.repository.MembershipRepository
import bg.taxfiller.security.authz.DenyReason
import bg.taxfiller.web.ConflictException
import bg.taxfiller.web.ForbiddenException
import bg.taxfiller.web.NotFoundException
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.time.Instant
import java.util.UUID

/** What a request needs besides its own rows. */
data class FirmErasureGate(
    val flags: FeatureFlags,
    val recent: RecentSignIn,
    val memberships: MembershipRepository,
    val partners: FirmPartnerRepository,
    val times: FirmErasureTimes,
)

/**
 * A partner asks for the deletion of the firm or of one client group, and it is confirmed a second time (V48, ADR 0007).
 * Only an active partner in person who just proved who they are. The second confirmation is another partner's. A person
 * confirms their own request, a day later at the earliest, only in a firm that had no other partner from one firm waiting
 * time before the request until then: removing the others first gets nobody round them. Until the waiting time is over any
 * partner can cancel. The other partners, and whoever was one within that time, hear of each step. Nothing is deleted here
 * ([FirmErasureProgressService]). Behind `firm.data_erasure`: off, everything is 404.
 */
@Service
class FirmErasureRequestService(
    private val erasures: FirmErasureRepository,
    private val views: FirmErasureViews,
    private val events: FirmErasureEventRecorder,
    private val gate: FirmErasureGate,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(FirmErasureRequestService::class.java)

    /** 409 `erasure_pending` while the firm's own deletion, or this client group's, is open. */
    @Transactional
    fun request(
        caller: FirmErasureCaller,
        clientId: UUID?,
        handover: DataHandover,
    ): FirmErasureView {
        requirePartnerInPerson(caller)
        gate.memberships.lockActivePartners(caller.firmId)
        val open = erasures.openOfFirm(caller.firmId)
        if (open.any { it.clientId == null || it.clientId == clientId }) {
            throw ConflictException(PENDING, "A deletion was already asked for")
        }
        val now = clock.instant()
        val erasure =
            FirmErasure(
                id = UUID.randomUUID(),
                firmId = caller.firmId,
                clientId = clientId,
                state = FirmErasureState.REQUESTED,
                handover = handover,
                requestedBy = caller.userId,
                requestedAt = now,
                confirmedAt = null,
                notBefore = null,
                round = 0,
                askedAt = null,
                startedAt = null,
                announcedAt = null,
                completedAt = null,
            )
        erasures.insert(erasure)
        tell(DeletionStep.REQUESTED, erasure, caller, now)
        log.info("deletion asked for request={} firm={} client={} by={}", erasure.id, erasure.firmId, clientId != null, caller.userId)
        return views.of(erasure)
    }

    /**
     * The second confirmation: the waiting time starts and the services are asked for the first time, so that what stands
     * against it is known early. 409 `second_partner_required` for the person who asked when the firm has another partner or had
     * one lately, 409 `confirmation_too_early` for the only partner before a day has passed.
     */
    @Transactional
    fun confirm(
        caller: FirmErasureCaller,
        id: UUID,
    ): FirmErasureView {
        requirePartnerInPerson(caller)
        val erasure = own(caller, id)
        val now = clock.instant()
        if (erasure.state != FirmErasureState.REQUESTED || !now.isBefore(erasure.requestedAt.plus(gate.times.confirmWithin))) {
            throw ConflictException(NOT_POSSIBLE, "The request does not wait for a confirmation")
        }
        if (caller.userId == erasure.requestedBy) requireOnlyPartner(erasure)
        val waiting = if (erasure.clientId == null) gate.times.firmWaiting else gate.times.clientWaiting
        erasures.confirmed(id, caller.userId, now, now.plus(waiting))
        erasures.asked(id, 1, now)
        val confirmed = checkNotNull(erasures.find(id))
        events.asked(confirmed, now)
        tell(DeletionStep.CONFIRMED, confirmed, caller, now)
        log.info("deletion confirmed request={} firm={} by={}", id, erasure.firmId, caller.userId)
        return views.of(confirmed)
    }

    /** Any active partner, until the deletion started; no fresh sign-in is needed to keep the data. */
    @Transactional
    fun cancel(
        caller: FirmErasureCaller,
        id: UUID,
    ): FirmErasureView {
        requirePartner(caller)
        val erasure = own(caller, id)
        if (!erasure.state.isCancellable) throw ConflictException(NOT_POSSIBLE, "The deletion can no longer be cancelled")
        val now = clock.instant()
        erasures.ended(id, FirmErasureState.CANCELLED, caller.userId, now)
        tell(DeletionStep.CANCELLED, erasure, caller, now)
        log.info("deletion cancelled request={} firm={} by={}", id, erasure.firmId, caller.userId)
        return views.of(checkNotNull(erasures.find(id)))
    }

    /** The firm's requests, newest first, each with where every service stands. */
    @Transactional(readOnly = true)
    fun list(caller: FirmErasureCaller): List<FirmErasureView> {
        requirePartner(caller)
        return erasures.ofFirm(caller.firmId).map(views::of)
    }

    /** Locks the partners first, so that nobody joins or leaves them while this is decided. */
    private fun requireOnlyPartner(erasure: FirmErasure) {
        gate.memberships.lockActivePartners(erasure.firmId)
        if (gate.partners.hadAnotherPartner(erasure.firmId, erasure.requestedBy, lookBack(erasure))) {
            throw ConflictException("second_partner_required", "Another partner confirms the deletion")
        }
        if (clock.instant().isBefore(erasure.requestedAt.plus(gate.times.ownConfirmationAfter))) {
            throw ConflictException("confirmation_too_early", "Confirm it again a day after asking")
        }
    }

    /** From when on a partner who left still counts: one firm waiting time before the request, for a client group too. */
    private fun lookBack(erasure: FirmErasure): Instant = erasure.requestedAt.minus(gate.times.firmWaiting)

    /** Tells every other partner of now and of the time looked back on. Nobody is named, and neither is what is deleted. */
    private fun tell(
        step: DeletionStep,
        erasure: FirmErasure,
        caller: FirmErasureCaller,
        now: Instant,
    ) {
        val others = gate.partners.partnersSince(erasure.firmId, lookBack(erasure)) - caller.userId
        if (others.isNotEmpty()) events.partnersTold(step, erasure.firmId, others, now)
    }

    private fun own(
        caller: FirmErasureCaller,
        id: UUID,
    ): FirmErasure = erasures.lock(id)?.takeIf { it.firmId == caller.firmId } ?: throw NotFoundException(NOT_FOUND)

    private fun requirePartnerInPerson(caller: FirmErasureCaller) {
        requirePartner(caller)
        gate.recent.require(caller.userId, caller.sessionId)
    }

    /** The membership as it is now, not as the token says: a partner who was deactivated a minute ago is none. */
    private fun requirePartner(caller: FirmErasureCaller) {
        if (!gate.flags.enabled(FeatureFlags.FIRM_ERASURE)) throw NotFoundException()
        if (caller.delegated) throw ForbiddenException(DenyReason.OWNER_IN_PERSON_REQUIRED.code)
        val membership = gate.memberships.activeOf(caller.userId, caller.firmId)
        if (membership == null || FirmRoleRules.PARTNER !in membership.roles) throw ForbiddenException(DenyReason.PARTNER_ONLY.code)
    }

    companion object {
        const val PENDING = "erasure_pending"
        const val NOT_POSSIBLE = "erasure_state"
        const val NOT_FOUND = "erasure_not_found"
    }
}
