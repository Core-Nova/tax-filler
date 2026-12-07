package bg.taxfiller.identity.model

import bg.taxfiller.security.authz.FirmRole
import bg.taxfiller.security.authz.FirmRoleBundles
import bg.taxfiller.security.authz.Permission
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** An accountancy firm (`firm`, AX04). [version] goes back in `If-Match` when its settings change. */
data class Firm(
    val id: UUID,
    val name: String,
    val defaultLanguage: String,
    val timezone: String,
    val mailDomain: String?,
    val version: Int,
    val createdAt: Instant,
    val updatedAt: Instant,
)

/** What a new firm starts with; the creator becomes its first partner. */
data class NewFirm(
    val name: String,
    val defaultLanguage: String,
    val timezone: String,
    val mailDomain: String?,
)

/** A change to the firm's settings; null leaves a field as it is. */
data class FirmChange(
    val name: String?,
    val defaultLanguage: String?,
    val timezone: String?,
)

/** Whether a member may work in the firm: [INACTIVE] after a partner deactivated them. */
enum class MemberStatus(
    val code: String,
) {
    ACTIVE("active"),
    INACTIVE("inactive"),
    ;

    companion object {
        fun of(code: String): MemberStatus = entries.first { it.code == code }
    }
}

/** A person's membership of a firm (`membership`): firm role keys, an optional team, and the handover when they left. */
data class Membership(
    val id: UUID,
    val firmId: UUID,
    val userId: UUID,
    val roles: Set<String>,
    val status: MemberStatus,
    val team: String?,
    val version: Int,
    val joinedAt: Instant,
    val deactivatedAt: Instant?,
    val handoverTo: UUID?,
) {
    val isActive: Boolean get() = status == MemberStatus.ACTIVE

    companion object {
        /** A new active membership of [userId] in [firmId] with [roles], joined [at]. */
        fun joining(
            firmId: UUID,
            userId: UUID,
            roles: Set<String>,
            at: Instant,
        ): Membership = Membership(UUID.randomUUID(), firmId, userId, roles, MemberStatus.ACTIVE, null, 1, at, null, null)
    }
}

/** One of my memberships with the firm's name, for the firm switcher. [active] marks the firm in my token. */
data class MyFirm(
    val firmId: UUID,
    val name: String,
    val roles: Set<String>,
    val status: MemberStatus,
    val active: Boolean,
)

/** A change to a member: new roles, a new team (blank clears it); null leaves a field as it is. */
data class MemberChange(
    val roles: Set<String>?,
    val team: String?,
)

/** An invitation to join a firm (`firm_invitation`); the address is known only as a hash. */
data class FirmInvitation(
    val id: UUID,
    val firmId: UUID,
    val emailHash: String,
    val roles: Set<String>,
    val status: InvitationStatus,
    val expiresAt: Instant,
    val createdBy: UUID,
    val createdAt: Instant,
    val acceptedBy: UUID?,
    val acceptedAt: Instant?,
    val version: Int,
) {
    fun isOpen(now: Instant): Boolean = status == InvitationStatus.OPEN && now.isBefore(expiresAt)
}

/** A new firm invitation as stored: hashes of the address and of the code that goes into the mail. */
data class NewFirmInvitation(
    val id: UUID,
    val firmId: UUID,
    val emailHash: String,
    val codeHash: String,
    val roles: Set<String>,
    val expiresAt: Instant,
    val createdBy: UUID,
    val createdAt: Instant,
)

/** A member's absence (`absence`): dates and who covers, never a reason. */
data class Absence(
    val id: UUID,
    val firmId: UUID,
    val membershipId: UUID,
    val startsOn: LocalDate,
    val endsOn: LocalDate,
    val coverMembershipId: UUID?,
    val version: Int,
    val createdBy: UUID,
    val createdAt: Instant,
)

/** An absence as the caller sees it: [mayRemove] when it is their own or they manage the members. */
data class AbsenceView(
    val absence: Absence,
    val mayRemove: Boolean,
)

/** What an absence is asked with. */
data class AbsenceRequest(
    val membershipId: UUID,
    val startsOn: LocalDate,
    val endsOn: LocalDate,
    val coverMembershipId: UUID?,
)

/**
 * The caller acting in their active firm: account id, the firm from the token (`ws`) and the firm roles in it
 * (`ws_roles`). Built by the controller from the token after `@Requires(resource = ACTIVE_FIRM)` allowed it.
 */
data class FirmCaller(
    val userId: UUID,
    val firmId: UUID,
    val roles: Set<String>,
)

/** Who may receive a grant (V10): one accountant, or a whole firm whose working members may use it. */
enum class GranteeKind(
    val code: String,
) {
    ACCOUNTANT("accountant"),
    FIRM("firm"),
    ;

    companion object {
        fun of(code: String): GranteeKind = entries.first { it.code == code }
    }
}

/** The firm role keys of the catalogue (`firmRoles`) and what they hold. */
object FirmRoleRules {
    val KEYS: Set<String> = FirmRole.entries.map { it.key }.toSet()
    const val PARTNER = "partner"

    /** Roles whose members may accept a grant for the firm. */
    val GRANT_ACCEPTERS: Set<String> = setOf(PARTNER, FirmRole.ACCOUNTANT.key)

    /** Roles whose members may act for a client under a grant to the firm. */
    val GRANT_USERS: Set<String> = setOf(PARTNER, FirmRole.ACCOUNTANT.key, FirmRole.ASSISTANT.key)

    fun valid(roles: Collection<String>): Boolean = roles.isNotEmpty() && KEYS.containsAll(roles)

    /** Whether any of [roles] holds [permission] in its catalogue bundle. */
    fun holds(
        roles: Collection<String>,
        permission: Permission,
    ): Boolean =
        roles
            .mapNotNull { FirmRole.fromKey(it) }
            .any { FirmRoleBundles.BY_ROLE[it]?.permissions?.contains(permission) == true }
}
