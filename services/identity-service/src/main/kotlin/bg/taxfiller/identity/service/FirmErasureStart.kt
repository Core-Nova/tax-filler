package bg.taxfiller.identity.service

import bg.taxfiller.identity.event.FirmErasureEventRecorder
import bg.taxfiller.identity.event.GrantEventRecorder
import bg.taxfiller.identity.model.FirmErasure
import bg.taxfiller.identity.repository.DelegationGrantRepository
import bg.taxfiller.identity.repository.FirmErasureRepository
import bg.taxfiller.identity.repository.FirmPartnerRepository
import bg.taxfiller.identity.repository.MembershipRepository
import bg.taxfiller.messaging.GrantEndReason
import bg.taxfiller.records.erasure.ErasureScope
import bg.taxfiller.records.erasure.ScopeErasureService
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Component
import org.springframework.stereotype.Service
import java.time.Instant
import java.util.UUID

/**
 * The moment a deletion starts (V48), in the caller's transaction: nobody works in the firm any more (memberships end as a
 * deactivation does, the clients' grants to the firm are revoked), identity marks the scope for its own part, and every
 * service is told. Everything or nothing.
 */
@Service
class FirmErasureStart(
    private val erasures: FirmErasureRepository,
    private val rows: ClosingRows,
    private val members: MemberService,
    private val tell: FirmErasureTellers,
) {
    private val log = LoggerFactory.getLogger(FirmErasureStart::class.java)

    fun start(
        erasure: FirmErasure,
        now: Instant,
    ) {
        val taxpayers = if (erasure.clientId == null) closeFirm(erasure, now) else emptyList()
        erasures.started(erasure.id, now, taxpayers)
        tell.own.announced(ErasureScope(erasure.id, erasure.firmId, erasure.clientId), erasure.round, taxpayers)
        tell.services.deleted(erasure.copy(taxpayerIds = taxpayers), now)
        log.info("deletion started request={} firm={} client={}", erasure.id, erasure.firmId, erasure.clientId != null)
    }

    /** The managed taxpayers the firm's workspace held, to be named to the services. */
    private fun closeFirm(
        erasure: FirmErasure,
        now: Instant,
    ): List<UUID> {
        val by = erasure.requestedBy
        val ended = rows.memberships.listByFirm(erasure.firmId, Int.MAX_VALUE).mapNotNull { members.endForDeletedFirm(it, by) }
        val revoked = rows.grants.listHeldByFirm(erasure.firmId).mapNotNull { rows.grants.revoke(it.id, now, by) }
        revoked.forEach { tell.grants.ended(it, GrantEndReason.REVOKED, erasure.requestedBy) }
        val taxpayers = rows.partners.closeWorkspaceClients(erasure.firmId)
        log.info("firm closed firm={} members={} grants={} clients={}", erasure.firmId, ended.size, revoked.size, taxpayers.size)
        return taxpayers
    }
}

/** The rows that end with the firm. */
@Component
class ClosingRows(
    val memberships: MembershipRepository,
    val grants: DelegationGrantRepository,
    val partners: FirmPartnerRepository,
)

/** Who hears of the start: identity's own part, the other services, and whoever follows grants. */
data class FirmErasureTellers(
    val own: ScopeErasureService,
    val services: FirmErasureEventRecorder,
    val grants: GrantEventRecorder,
)
