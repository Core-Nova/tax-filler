package bg.taxfiller.identity.dto

import java.time.Instant
import java.util.UUID

/** `GET /v1/users/me/export`: the account's own data. No password hash, no second-factor secret, no recovery code, no token. */
data class AccountExportDto(
    val account: ExportAccountDto,
    val consents: List<ExportConsentDto>,
    val sessions: List<ExportSessionDto>,
    val mfa: ExportMfaDto,
    /** AF21: the account's phone number; null when it has none. */
    val phone: ExportPhoneDto? = null,
)

data class ExportAccountDto(
    val id: UUID,
    val email: String,
    val emailVerified: Boolean,
    val status: String,
    val roles: List<String>,
    val createdAt: Instant,
    val lastSignInAt: Instant?,
)

/** One consent decision (D15); [givenAt] is the time of the decision, also for a withdrawal. */
data class ExportConsentDto(
    val kind: String,
    val version: String,
    val givenAt: Instant,
    val decision: String,
    val channel: String?,
)

/** A signed-in device: coarse label and times; no session id and no address. */
data class ExportSessionDto(
    val device: String?,
    val createdAt: Instant,
    val lastSeenAt: Instant,
)

/** The account's phone number (E.164) and when it was verified (null: not verified). */
data class ExportPhoneDto(
    val number: String,
    val verifiedAt: Instant?,
)

data class ExportMfaDto(
    val enrolled: Boolean,
)
