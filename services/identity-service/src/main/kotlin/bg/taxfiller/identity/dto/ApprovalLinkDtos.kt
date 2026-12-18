package bg.taxfiller.identity.dto

import jakarta.validation.constraints.Max
import jakarta.validation.constraints.Min
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Size

/**
 * `POST /v1/workspaces/{id}/clients/{taxpayerId}/approval-links` (AC07): the preparation the link is bound to, as the BFF
 * read it from filing-service (and submission-service) with the custodian token.
 */
data class ApprovalLinkCreateRequest(
    @field:NotBlank @field:Size(max = 36) val caseId: String,
    @field:NotNull @field:Min(0) @field:Max(Int.MAX_VALUE.toLong()) val caseVersion: Int?,
    @field:Size(max = 36) val preparationId: String? = null,
)

/** One approval link as the workspace sees it: ids, the binding, the status and its times; never the token. */
data class ApprovalLinkDto(
    val id: String,
    val taxpayerId: String,
    val caseId: String,
    val caseVersion: Int,
    val preparationId: String?,
    val status: String,
    val expired: Boolean,
    val expiresAt: String,
    val createdAt: String,
    val usedAt: String?,
)

data class ApprovalLinksDto(
    val items: List<ApprovalLinkDto>,
)

/** The link token from the page's path, in the body (a JSON body is never logged and never kept by a proxy). */
data class ApprovalLinkTokenRequest(
    @field:NotBlank @field:Size(max = 100) val token: String,
)

/** The link token and the 6-digit code from the second mail. */
data class ApprovalLinkVerifyRequest(
    @field:NotBlank @field:Size(max = 100) val token: String,
    @field:NotBlank @field:Size(max = 12) val code: String,
)

/** What the link page shows before the code. */
data class ApprovalLinkStateDto(
    val expiresAt: String,
    val codeSent: Boolean,
)

/** A code went out; it works until [codeExpiresAt]. */
data class ApprovalCodeSentDto(
    val codeExpiresAt: String,
)

/** The approval token for filing-service (`aud` `taxfiller-approval-link`), for the BFF only. */
data class ApprovalTokenDto(
    val approvalToken: String,
    val expiresAt: String,
)
