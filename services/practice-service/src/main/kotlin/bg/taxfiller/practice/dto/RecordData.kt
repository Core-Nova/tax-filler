package bg.taxfiller.practice.dto

import com.fasterxml.jackson.annotation.JsonInclude
import jakarta.validation.Valid
import jakarta.validation.constraints.Email
import jakarta.validation.constraints.Max
import jakarta.validation.constraints.Min
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size
import java.time.LocalDate
import java.util.UUID

// The `*Data` schemas of contracts/openapi/practice.yaml: a create's body, an edit after the merge patch, and `data`
// in every response. Fields are nullable so a missing one is a 400 `validation_failed` naming it, not a parse error.
// Member ids are account ids (token `sub`, identity `MemberData.userId`), the id the access checks use.

/** `ClientGroupData`. `leadId` and `restricted` mirror the assignment; `handoverDate` is set by offboarding. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class ClientGroupData(
    @field:NotBlank @field:Size(max = 120) val name: String? = null,
    @field:NotNull @field:Pattern(regexp = "person|company|family") val kind: String? = null,
    @field:Min(1900) @field:Max(2100) val since: Int? = null,
    val leadId: UUID? = null,
    @field:Size(max = 300) val riskNote: String? = null,
    val handoverDate: LocalDate? = null,
    val restricted: Boolean? = null,
)

/** `EntityData`: a company or person in a client group. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class EntityData(
    @field:NotNull val clientId: UUID? = null,
    @field:NotBlank @field:Size(max = 160) val name: String? = null,
    @field:NotNull @field:Pattern(regexp = "company|sole_trader|person|association") val entityKind: String? = null,
    @field:Size(max = 20) val registerId: String? = null,
    val vatRegistered: Boolean? = null,
    @field:Pattern(regexp = "^[0-9]{2}-[0-9]{2}$") val yearEnd: String? = null,
)

/** One role of a contact: for one entity, or the whole client group when [entityId] is null. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class ContactRole(
    val entityId: UUID? = null,
    @field:NotNull @field:Pattern(regexp = "owner|director|accountant_contact|billing|approver|other") val role: String? = null,
)

/** `ContactData`: a person the firm talks to. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class ContactData(
    @field:NotNull val clientId: UUID? = null,
    @field:NotBlank @field:Size(max = 120) val name: String? = null,
    @field:Email @field:Size(max = 254) val email: String? = null,
    @field:Size(max = 30) val phone: String? = null,
    @field:Pattern(regexp = "bg|en") val language: String? = null,
    @field:NotNull @field:Size(max = 20) @field:Valid val roles: List<ContactRole>? = null,
)

/** `FactData`: a pinned fact. `pinnedBy` is the member who pinned it, set by the server. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class FactData(
    @field:NotNull val clientId: UUID? = null,
    val entityId: UUID? = null,
    @field:NotBlank @field:Size(max = 300) val text: String? = null,
    val pinnedBy: UUID? = null,
)

/** `AssignmentData`: lead, backup and team of a client group, and whether only they may see it. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class AssignmentData(
    @field:NotNull val clientId: UUID? = null,
    @field:NotNull val leadId: UUID? = null,
    val backupId: UUID? = null,
    @field:Size(max = 50) val teamIds: List<UUID>? = null,
    val restricted: Boolean? = null,
)
