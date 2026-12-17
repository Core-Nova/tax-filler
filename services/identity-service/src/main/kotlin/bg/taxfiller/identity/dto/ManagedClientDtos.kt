package bg.taxfiller.identity.dto

import jakarta.validation.constraints.Email
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size

/** `POST /v1/workspaces/{id}/clients`: the accountant's label for the client and, optionally, their contact address. */
data class ManagedClientCreateRequest(
    @field:NotBlank @field:Size(max = 200) val displayName: String,
    @field:Email @field:Size(max = 254) val email: String? = null,
)

/** `POST /v1/workspaces/{id}/clients/{taxpayerId}/invite`: where the claim link goes. */
data class ManagedClientInviteRequest(
    @field:NotBlank @field:Email @field:Size(max = 254) val email: String,
)

/**
 * A managed client (AC06): the taxpayer id, the accountant's label, `status` (`active`, `archived`, `claimed`) and
 * whether a claim link was sent. Never the contact address.
 */
data class ManagedClientDto(
    val taxpayerId: String,
    val workspaceId: String,
    val displayName: String,
    val status: String,
    val invited: Boolean,
    val createdAt: String,
    val archivedAt: String?,
    val claimedAt: String?,
)

data class ManagedClientsDto(
    val items: List<ManagedClientDto>,
)

/**
 * `POST /v1/client-claims/accept`: the code from the claim mail (in the body, never in a URL), the new account's address
 * (must be the invited one), password, the acceptance of the terms (required) and its channel.
 */
data class ClientClaimRequest(
    @field:NotBlank @field:Size(max = 200) val code: String,
    @field:NotBlank @field:Email @field:Size(max = 254) val email: String,
    @field:NotBlank @field:Size(max = 128) val password: String,
    val acceptTerms: Boolean? = null,
    @field:Pattern(regexp = "web|app") val channel: String? = null,
)

/** The answer to a claim: the new account (its id is the taxpayer's) and whether the workspace got a grant. */
data class ClientClaimDto(
    val status: String,
    val accountId: String,
    val grantId: String?,
)
