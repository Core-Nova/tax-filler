package bg.taxfiller.identity.service

import bg.taxfiller.identity.event.FirmEventRecorder
import bg.taxfiller.identity.model.AcceptanceParty
import bg.taxfiller.identity.model.AcceptedDocument
import bg.taxfiller.identity.model.Firm
import bg.taxfiller.identity.model.FirmRoleRules
import bg.taxfiller.identity.model.Membership
import bg.taxfiller.identity.model.NewFirm
import bg.taxfiller.identity.repository.ActiveFirmRepository
import bg.taxfiller.identity.repository.AdminUserRepository
import bg.taxfiller.identity.repository.FirmRepository
import bg.taxfiller.identity.repository.MembershipRepository
import bg.taxfiller.security.Role
import bg.taxfiller.security.authz.DenyReason
import bg.taxfiller.web.ForbiddenException
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.util.UUID

/** Creates a firm (AX04): an accountant with a second factor becomes its partner and accepts its contract for it (V46). */
@Service
class FirmCreationService(
    private val firms: FirmRepository,
    private val memberships: MembershipRepository,
    private val activeFirms: ActiveFirmRepository,
    private val users: AdminUserRepository,
    private val events: FirmEventRecorder,
    private val acceptances: LegalAcceptanceService,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(FirmCreationService::class.java)

    /**
     * Creates the firm with the caller as its partner and makes it their active firm. Only an ACCOUNTANT (else 403
     * `permission_missing`) with a second factor enrolled (else 403 `second_factor_required`): every firm role needs one.
     * V46: [accepted] must hold the accountant terms and the data processing addendum at their versions in force (else
     * `terms_not_accepted`, `outdated_version`); they are recorded for the firm in the same transaction, so no firm
     * exists without its contract.
     */
    @Transactional
    fun create(
        userId: UUID,
        firm: NewFirm,
        accepted: List<AcceptedDocument>,
    ): Firm {
        if (Role.ACCOUNTANT !in users.roles(userId)) throw ForbiddenException(DenyReason.PERMISSION_MISSING.code)
        if (users.findById(userId)?.mfaEnabled != true) throw ForbiddenException(DenyReason.SECOND_FACTOR_REQUIRED.code)
        requireZone(firm.timezone)
        acceptances.requireAll(AcceptanceParty.FIRM, accepted)
        val now = clock.instant()
        val id = UUID.randomUUID()
        firms.insert(id, firm, userId, now)
        acceptances.recordForNewFirm(id, userId, accepted)
        val partner = Membership.joining(id, userId, setOf(FirmRoleRules.PARTNER), now)
        memberships.insert(partner)
        activeFirms.set(userId, id)
        events.firmCreated(partner, userId)
        events.memberJoined(partner, userId)
        log.info("firm created firm={} partner={}", id, partner.id)
        return firms.findById(id)!!
    }
}
