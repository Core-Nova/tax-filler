package bg.taxfiller.identity.dto

import jakarta.validation.Valid
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.Size

/**
 * `POST /users/me/accountant-profile`: what the person asks to be verified with. V46: [acceptances] holds the accountant
 * terms at the version shown; needed the first time, and later only while no acceptance on record counts.
 */
data class AccountantApplicationDto(
    @field:NotBlank @field:Size(max = 120) val displayName: String?,
    @field:Size(max = 40) val registrationNumber: String? = null,
    @field:Valid @field:Size(max = 5) val acceptances: List<AcceptedDocumentDto>? = null,
)

/** The person's own profile and where its verification stands. */
data class AccountantProfileDto(
    val status: String,
    val displayName: String,
    val registrationNumber: String?,
    val submittedAt: String,
    val decidedAt: String?,
    val decisionReason: String?,
)

/** `POST /admin/accountants/{userId}/reject|suspend`: a closed reason code, never free text. */
data class AccountantDecisionRequest(
    @field:NotBlank @field:Size(max = 40) val reason: String?,
)

/** A profile as staff see it in the queue. */
data class AdminAccountantDto(
    val userId: String,
    val email: String,
    val displayName: String,
    val registrationNumber: String?,
    val status: String,
    val submittedAt: String,
    val decidedBy: String?,
    val decidedAt: String?,
    val decisionReason: String?,
)

data class AdminAccountantListDto(
    val items: List<AdminAccountantDto>,
)

/** `GET /users/me/tier` (AC02): the account tier, the upgrade request (null before the first) and whether a downgrade is possible. */
data class AccountTierDto(
    val tier: String,
    val request: AccountantProfileDto?,
    val canDowngrade: Boolean,
    /** Why a downgrade is refused now (`downgrade_blocked_active_grants`, `downgrade_blocked_firm_partner`); null otherwise. */
    val downgradeBlockedBy: String?,
)
