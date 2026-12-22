package bg.taxfiller.identity.dto

import jakarta.validation.constraints.Email
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** `POST /v1/delegations/invitations`: whom to invite and the terms of the grant; [lastDay] is the grant's last day. */
data class InvitationCreateRequest(
    @field:NotBlank @field:Email @field:Size(max = 254) val email: String,
    @field:NotNull @field:Size(min = 1, max = 10) val scopes: List<String>?,
    @field:NotNull @field:Size(min = 1, max = 10) val taxYears: List<Int>?,
    @field:Size(max = 10) val countries: List<String>? = null,
    @field:NotNull val lastDay: LocalDate?,
)

/**
 * `POST /v1/delegations/firm` (AF57): a portal contact gives the firm she is a contact of a grant for her return of
 * [taxYear] in [country] with [scopes]; [lastDay] (optional) is the grant's last day.
 */
data class FirmClientGrantCreateRequest(
    @field:NotNull val firmId: UUID?,
    @field:NotNull val taxYear: Int?,
    @field:NotNull @field:Pattern(regexp = "^[A-Za-z]{2}$") val country: String?,
    @field:NotNull @field:Size(min = 1, max = 10) val scopes: List<String>?,
    val lastDay: LocalDate? = null,
)

/**
 * `POST /v1/delegations/invitations/accept`: the code from the invitation mail (in the body, never in a URL); [forFirm]
 * gives the grant to the caller's active firm instead of to the caller (AX04).
 */
data class InvitationAcceptRequest(
    @field:NotBlank @field:Size(max = 200) val code: String,
    val forFirm: Boolean? = null,
)

/** An invitation as its sender sees it: no address (only its hash is stored) and no code. */
data class InvitationDto(
    val id: String,
    val status: String,
    val scopes: List<String>,
    val taxYears: List<Int>,
    val countries: List<String>,
    val grantExpiresAt: Instant,
    val expiresAt: Instant,
    val createdAt: Instant,
)

/**
 * A grant; [clientUserId] and [accountantUserId] are account ids (no names or addresses here). [granteeKind] is
 * `accountant` or `firm`; [firmId] is the firm of a firm grant (null otherwise), [accountantUserId] then the member who accepted.
 */
data class GrantDto(
    val id: String,
    val clientUserId: String,
    val accountantUserId: String,
    val scopes: List<String>,
    val taxYears: List<Int>,
    val countries: List<String>,
    val expiresAt: Instant,
    val status: String,
    val createdAt: Instant,
    val revokedAt: Instant?,
    val granteeKind: String,
    val firmId: String?,
)

/** `GET /v1/delegations`: what I gave (as a client), what I hold (as an accountant) and my open invitations. */
data class MyDelegationsDto(
    val given: List<GrantDto>,
    val held: List<GrantDto>,
    val invitations: List<InvitationDto>,
)

/** `POST /v1/authz/check`: the record asked about. [country] is carried for the multi-country design and not decided on yet. */
data class AuthzResourceDto(
    @field:NotBlank @field:Size(max = 40) val type: String,
    @field:NotBlank @field:Size(max = 100) val id: String,
    @field:Size(max = 100) val owner: String? = null,
    val taxYear: Int? = null,
    @field:Size(max = 2) val country: String? = null,
    val locked: Boolean = false,
)

data class AuthzCheckRequest(
    @field:NotBlank @field:Size(max = 60) val permission: String,
    @field:NotNull val resource: AuthzResourceDto?,
)

/** The decision: `allow` with relationship, bundle and second-approver flag, or `deny` with the reason. */
data class AuthzCheckResponse(
    val decision: String,
    val relationship: String? = null,
    val bundle: String? = null,
    val needsSecondApprover: Boolean = false,
    val reason: String? = null,
)
