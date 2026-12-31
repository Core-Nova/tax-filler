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
    /** V49: linked outside accounts (Google). */
    val linkedAccounts: List<ExportLinkedAccountDto>,
    /** V49: null when the person never asked to work as an accountant. */
    val accountantProfile: ExportAccountantProfileDto?,
    /** V49: access given to accountants and firms, also ended, newest first. */
    val accessGiven: List<ExportAccessGivenDto>,
    /** V46: accountant documents the person accepted. */
    val acceptances: List<ExportAcceptanceDto>,
)

/** A linked outside account: the provider, the id it gave us for the person, the time of linking. Never a token. */
data class ExportLinkedAccountDto(
    val provider: String,
    val accountId: String,
    val linkedAt: Instant,
)

data class ExportAccountantProfileDto(
    val status: String,
    val displayName: String,
    val registrationNumber: String?,
    val submittedAt: Instant,
    val decidedAt: Instant?,
    val decisionReason: String?,
)

/** One access the person gave; for a firm [accountantUserId] is the member who accepted it. */
data class ExportAccessGivenDto(
    val id: UUID,
    val granteeKind: String,
    val accountantUserId: UUID,
    val firmId: UUID?,
    val scopes: List<String>,
    val taxYears: List<Int>,
    val countries: List<String>,
    val createdAt: Instant,
    val expiresAt: Instant,
    val status: String,
    val revokedAt: Instant?,
)

/** [firmId] is null when the person accepted for themselves. */
data class ExportAcceptanceDto(
    val document: String,
    val version: String,
    val acceptedAt: Instant,
    val firmId: UUID?,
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
