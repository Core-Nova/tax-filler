package bg.taxfiller.identity.dto

import jakarta.validation.Valid
import jakarta.validation.constraints.Email
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/**
 * `POST /v1/firms`: the new firm's settings; the caller becomes its partner. V46: [acceptances] holds the accountant terms
 * and the data processing addendum at the versions shown; without both the firm is not created.
 */
data class FirmCreateRequest(
    @field:NotBlank @field:Size(max = 200) val name: String,
    @field:Pattern(regexp = LANGUAGES) val defaultLanguage: String? = null,
    @field:Size(min = 1, max = 60) val timezone: String? = null,
    @field:Size(max = 253) @field:Pattern(regexp = DOMAIN) val mailDomain: String? = null,
    @field:Valid @field:Size(max = 5) val acceptances: List<AcceptedDocumentDto>? = null,
)

/** `PATCH /v1/firms/current` (merge patch): an absent or null field stays as it is. */
data class FirmPatchRequest(
    @field:Size(min = 1, max = 200) @field:Pattern(regexp = ".*\\S.*") val name: String? = null,
    @field:Pattern(regexp = LANGUAGES) val defaultLanguage: String? = null,
    @field:Size(min = 1, max = 60) val timezone: String? = null,
)

/** A firm's settings; [version] goes back in `If-Match`. */
data class FirmDto(
    val id: String,
    val name: String,
    val defaultLanguage: String,
    val timezone: String,
    val mailDomain: String?,
    val version: Int,
)

/** One of my memberships, for the firm switcher; [active] is the firm in my token (after the next refresh). */
data class MyFirmDto(
    val firmId: String,
    val name: String,
    val roles: List<String>,
    val status: String,
    val active: Boolean,
)

data class MyFirmsDto(
    val items: List<MyFirmDto>,
)

/** `POST /v1/users/me/active-firm`. */
data class ActiveFirmRequest(
    @field:NotBlank @field:Size(max = 64) val firmId: String,
)

/** A record's state: `key` per record type, `tone` for the chip (the BFF adds the label). */
data class RecordStatusDto(
    val key: String,
    val tone: String,
)

/** Something this caller may do to the record now. */
data class RecordActionDto(
    val key: String,
    val kind: String,
    val to: String? = null,
    val input: List<String>? = null,
)

/** Why a record no longer changes; firm tenancy records are never locked, so it is always null here. */
data class RecordLockDto(
    val reason: String,
)

/** The shared record shape of the firm workspace (contracts/openapi/practice.yaml `RecordEnvelope`). */
data class RecordEnvelope<T>(
    val id: String,
    val type: String,
    val version: Int,
    val firmId: String,
    val data: T,
    val status: RecordStatusDto,
    val actions: List<RecordActionDto>,
    val lock: RecordLockDto?,
    val createdAt: Instant,
    val updatedAt: Instant,
    val links: Map<String, String> = emptyMap(),
)

/** A list of records; [nextCursor] is null: firms are small and one page holds them (at most 500). */
data class RecordPage<T>(
    val items: List<RecordEnvelope<T>>,
    val nextCursor: String?,
)

/** `data` of a member record: ids, roles and dates; no name or address. */
data class MemberData(
    val userId: String,
    val roles: List<String>,
    val team: String?,
    val joinedAt: Instant,
    val deactivatedAt: Instant?,
    val handoverTo: String?,
)

/** `PATCH /v1/members/{id}`: new roles and team (an empty team clears it); absent or null stays as it is. */
data class MemberPatchRequest(
    @field:Size(min = 1, max = 5) val roles: List<String>? = null,
    @field:Size(max = 60) val team: String? = null,
)

/** `POST /v1/members/{id}/transitions`: `inactive` (input `handoverTo`, a membership id) or `active`. */
data class TransitionRequest(
    @field:NotBlank @field:Size(max = 40) val to: String,
    val input: Map<String, Any?>? = null,
)

/** `POST /v1/invites`: whom to invite and the firm roles they will hold. */
data class FirmInviteRequest(
    @field:NotBlank @field:Email @field:Size(max = 254) val email: String,
    @field:NotNull @field:Size(min = 1, max = 5) val roles: List<String>?,
)

/** `data` of an invitation record: never the address (only its hash is stored) nor the code. */
data class InviteData(
    val roles: List<String>,
    val expiresAt: Instant,
    val createdBy: String,
    val acceptedBy: String?,
    val acceptedAt: Instant?,
)

/** `POST /v1/invites/accept`: the code from the mail, in the body. */
data class FirmInviteAcceptRequest(
    @field:NotBlank @field:Size(max = 200) val code: String,
)

/** `POST /v1/contact-invites`: the portal access (practice-service's id) and the contact's address, for the mail only. */
data class ContactInviteRequest(
    @field:NotNull val portalAccessId: UUID?,
    @field:NotBlank @field:Email @field:Size(max = 254) val email: String,
)

/** The stored portal invitation: its id and end, never the address nor the code. */
data class ContactInviteDto(
    val id: String,
    val portalAccessId: String,
    val expiresAt: Instant,
)

/** `POST /v1/contact-invites/accept`: the firm whose portal the caller is joining. */
data class ContactJoinedDto(
    val firmId: String,
    val portalAccessId: String,
)

/** `POST /v1/absences`: whose absence, the first and last day, and optionally who covers. */
data class AbsenceCreateRequest(
    @field:NotBlank @field:Size(max = 64) val membershipId: String,
    @field:NotNull val startsOn: LocalDate?,
    @field:NotNull val endsOn: LocalDate?,
    @field:Size(max = 64) val coverMembershipId: String? = null,
)

/** `data` of an absence record: dates and membership ids, never a reason. */
data class AbsenceData(
    val membershipId: String,
    val startsOn: LocalDate,
    val endsOn: LocalDate,
    val coverMembershipId: String?,
)

private const val LANGUAGES = "^(bg|en)$"
private const val DOMAIN = "^[A-Za-z0-9.-]+\\.[A-Za-z]{2,}$"
