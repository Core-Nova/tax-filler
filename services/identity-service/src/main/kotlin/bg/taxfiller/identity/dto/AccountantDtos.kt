package bg.taxfiller.identity.dto

import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.Size

/** `POST /users/me/accountant-profile`: what the person asks to be verified with. */
data class AccountantApplicationDto(
    @field:NotBlank @field:Size(max = 120) val displayName: String?,
    @field:Size(max = 40) val registrationNumber: String? = null,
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
