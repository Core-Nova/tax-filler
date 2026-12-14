package bg.taxfiller.identity.model

import bg.taxfiller.security.Role
import bg.taxfiller.security.Roles
import java.time.Instant
import java.util.UUID

/** What the admin API reports about an account's state. */
enum class UserStatus(
    val wire: String,
) {
    ACTIVE("active"),
    UNVERIFIED("unverified"),
    LOCKED("locked"),
    DELETION_REQUESTED("deletion_requested"),
}

/** The staff roles of the catalogue: they must sign in with a second factor and may use the admin client. */
object StaffRoles {
    val ALL: Set<Role> = Roles.STAFF

    fun hasAny(roles: Set<Role>): Boolean = Roles.hasStaffRole(roles)
}

/** The caller of an admin or self-service endpoint, taken from the access token. */
data class Caller(
    val id: UUID,
    val roles: Set<Role>,
    val scopes: Set<String>,
) {
    fun has(role: Role): Boolean = role in roles
}

data class AdminUser(
    val id: UUID,
    val email: String,
    val status: UserStatus,
    val roles: Set<Role>,
    val createdAt: Instant,
    val lastSignInAt: Instant?,
    val mfaEnabled: Boolean,
    /** GS12: `password`, `google`; method names only, never a provider's subject id. */
    val signInMethods: List<String> = emptyList(),
)

/** A signed-in client of an account. [device] is a coarse "Browser on System" label taken when the session began, never an address. */
data class SessionInfo(
    val id: String,
    val createdAt: Instant,
    val lastSeenAt: Instant,
    val device: String? = null,
)

/** A fresh TOTP secret and the URI an authenticator app reads from a QR code. */
data class TotpEnrolment(
    val secret: String,
    val otpauthUri: String,
)

/** Result of checking a second-factor code. */
enum class CodeOutcome { OK, INVALID, LOCKED }

data class ActivationResult(
    val outcome: CodeOutcome,
    val recoveryCodes: List<String> = emptyList(),
)

/** What an account must do after its password was accepted. */
enum class MfaRequirement { NONE, VERIFY, ENROL }

data class MfaStatus(
    val enabled: Boolean,
    val recoveryCodesLeft: Int,
)
