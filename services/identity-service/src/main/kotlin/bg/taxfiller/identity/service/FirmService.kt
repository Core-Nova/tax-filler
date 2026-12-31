package bg.taxfiller.identity.service

import bg.taxfiller.identity.model.CONTACT_ROLE
import bg.taxfiller.identity.model.Firm
import bg.taxfiller.identity.model.FirmCaller
import bg.taxfiller.identity.model.FirmChange
import bg.taxfiller.identity.model.MyFirm
import bg.taxfiller.identity.model.Workspace
import bg.taxfiller.identity.repository.ActiveFirmRepository
import bg.taxfiller.identity.repository.FirmRepository
import bg.taxfiller.identity.repository.MembershipRepository
import bg.taxfiller.identity.repository.PortalContactRepository
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.ProblemException
import org.slf4j.LoggerFactory
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.time.DateTimeException
import java.time.ZoneId
import java.util.UUID

/**
 * Firms (AX04; [FirmCreationService] creates them): members list their firms and choose the active one (it goes into the
 * access token as `ws` at the next refresh); the partner changes the settings.
 */
@Service
class FirmService(
    private val firms: FirmRepository,
    private val memberships: MembershipRepository,
    private val activeFirms: ActiveFirmRepository,
    private val contacts: PortalContactRepository,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(FirmService::class.java)

    /** The firms the user is or was a member of, then those whose portal they may use now (role `contact`). */
    @Transactional(readOnly = true)
    fun mine(userId: UUID): List<MyFirm> = memberships.listOfUser(userId) + contacts.firmsOf(userId)

    /**
     * Makes [firmId] the caller's active firm; only a firm where they are an active member or a portal contact (else 404
     * `firm_not_found`).
     */
    @Transactional
    fun switchTo(
        userId: UUID,
        firmId: UUID?,
    ) {
        firmId?.let { workspaceIn(userId, it) } ?: throw NotFoundException(FIRM_NOT_FOUND)
        activeFirms.set(userId, firmId)
        log.info("active firm switched user={} firm={}", userId, firmId)
    }

    @Transactional(readOnly = true)
    fun current(caller: FirmCaller): Firm = firms.findById(caller.firmId) ?: throw NotFoundException(FIRM_NOT_FOUND)

    /** Applies the change when the firm is still at [expectedVersion]; else 409 `record_changed` with the current version. */
    @Transactional
    fun change(
        caller: FirmCaller,
        change: FirmChange,
        expectedVersion: Int,
    ): Firm {
        change.timezone?.let { requireZone(it) }
        val updated = firms.update(caller.firmId, change, expectedVersion, clock.instant())
        if (updated != null) {
            log.info("firm settings changed firm={} by={}", caller.firmId, caller.userId)
            return updated
        }
        val current = current(caller)
        throw RecordChanged(current.version)
    }

    /**
     * The user's place in their active firm, when they still have one: what goes into the token as `ws` and `ws_roles`.
     * Read at every token and refresh, so an ended membership or portal access takes the claim away.
     */
    @Transactional(readOnly = true)
    fun activeWorkspace(userId: UUID): Workspace? = activeFirms.of(userId)?.let { workspaceIn(userId, it) }

    /** The firm roles of an active member, or only `contact`: never both. */
    private fun workspaceIn(
        userId: UUID,
        firmId: UUID,
    ): Workspace? {
        memberships.activeOf(userId, firmId)?.let { return Workspace(firmId, it.roles) }
        return if (contacts.isContact(userId, firmId)) Workspace(firmId, setOf(CONTACT_ROLE)) else null
    }

    companion object {
        const val FIRM_NOT_FOUND = "firm_not_found"
    }
}

/** 400 `timezone_invalid` unless [zone] is a time zone Java knows; for a new firm and a change of one. */
internal fun requireZone(zone: String) {
    try {
        ZoneId.of(zone)
    } catch (_: DateTimeException) {
        throw ProblemException(HttpStatus.BAD_REQUEST, "timezone_invalid", "Unknown time zone")
    }
}

/** 409 `record_changed`: the record moved on since the caller read it; [currentVersion] is where it is now. */
class RecordChanged(
    currentVersion: Int,
) : ProblemException(
        HttpStatus.CONFLICT,
        "record_changed",
        "Changed by someone else",
        extensions = mapOf("currentVersion" to currentVersion),
    )
