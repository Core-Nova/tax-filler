package bg.taxfiller.compliance.dto

import com.fasterxml.jackson.annotation.JsonInclude
import jakarta.validation.Valid
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

// The schemas of contracts/openapi/compliance.yaml: a create's body, the parts' bodies, an edit after the merge patch,
// and `data` in every response. Fields are nullable so a missing one is a 400 `validation_failed` naming it, not a
// parse error. Member ids are account ids (token `sub`), the ids the access checks use. Answers and owners are personal
// data: sealed at rest and filled in for the response only.

/** `AmlAnswers`: the risk questions; the rating is computed from them. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class AmlAnswers(
    @field:NotNull @field:Pattern(regexp = "[A-Za-z]{2}") val country: String? = null,
    @field:NotNull @field:Pattern(regexp = "yes|no") val cash: String? = null,
    @field:NotNull @field:Pattern(regexp = "yes|no") val pep: String? = null,
    @field:NotNull @field:Pattern(regexp = "simple|complex") val owners: String? = null,
)

/** `AmlCheck`: one check of the file, who did it and when, and the date of its evidence. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class AmlCheck(
    @field:NotNull @field:Pattern(regexp = "id|reg|ubo|funds|pep|rating|partner") val key: String? = null,
    @field:NotNull val done: Boolean? = null,
    val doneAt: Instant? = null,
    val doneBy: String? = null,
    val evidenceDate: LocalDate? = null,
    @field:Size(max = 500) val note: String? = null,
)

/** `BeneficialOwnerData`: a beneficial owner as a caller sends it (sealed at rest). */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class BeneficialOwnerData(
    @field:NotBlank @field:Size(max = 200) val name: String? = null,
    @field:Size(max = 40) val identifier: String? = null,
    val birthDate: LocalDate? = null,
    @field:Pattern(regexp = "[A-Za-z]{2}") val country: String? = null,
    @field:NotNull @field:Pattern(regexp = "[0-9]{1,3}([.][0-9]{1,2})?") val sharePercent: String? = null,
    @field:Pattern(regexp = "shares|voting|other") val control: String? = null,
)

/** `BeneficialOwner`: an owner of the file, with the id the service gave it; superseded when taken off a submitted file. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class BeneficialOwner(
    @field:NotNull val id: UUID? = null,
    @field:NotBlank @field:Size(max = 200) val name: String? = null,
    @field:Size(max = 40) val identifier: String? = null,
    val birthDate: LocalDate? = null,
    @field:Pattern(regexp = "[A-Za-z]{2}") val country: String? = null,
    @field:NotNull @field:Pattern(regexp = "[0-9]{1,3}([.][0-9]{1,2})?") val sharePercent: String? = null,
    @field:Pattern(regexp = "shares|voting|other") val control: String? = null,
    val supersededAt: Instant? = null,
    val supersededBy: String? = null,
)

/**
 * `AmlDocumentRef`: a document in document-service and its kind; the file itself never comes here. AF33: an `id_card`
 * may carry the day the identity document expires ([expiresOn]), which the expiry alerts read; other kinds may not.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class AmlDocumentRef(
    @field:NotNull val documentId: UUID? = null,
    @field:NotNull @field:Pattern(regexp = "id_card|register_extract|ownership_declaration|funds_evidence|other") val kind: String? = null,
    val addedAt: Instant? = null,
    val expiresOn: LocalDate? = null,
    val supersededAt: Instant? = null,
    val supersededBy: String? = null,
)

/** `AmlRetention`: what `keepUntil` comes from once a partner changed it (the ordinary end, a later start, a later end). */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class AmlRetention(
    val baseUntil: LocalDate? = null,
    val countFrom: LocalDate? = null,
    val longerUntil: LocalDate? = null,
)

/** `AmlHold`: a partner's hold; the file is not deleted while it is there. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class AmlHold(
    @field:NotNull @field:Pattern(regexp = "firm_decision|legal_claim") val reason: String? = null,
    @field:NotNull val placedAt: Instant? = null,
    @field:NotNull val placedBy: String? = null,
)

/** `AmlFileCreate`: the client group the file is for, and optionally its first answers and a note. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class AmlFileCreate(
    @field:NotNull val clientId: UUID? = null,
    @field:Valid val answers: AmlAnswers? = null,
    @field:Size(max = 500) val note: String? = null,
)

/**
 * `AmlFileData`: the file. `PATCH` changes [lastReview], [nextReview] and [note] only; the rest is kept by the service
 * or changed by the parts' own operations. [keepUntil] is set when the relationship ends; a partner may set a later one
 * ([retention]) or a [hold].
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class AmlFileData(
    val clientId: UUID? = null,
    @field:Pattern(regexp = "low|medium|high") val rating: String? = null,
    val ratingReasons: List<String>? = null,
    @field:Valid val answers: AmlAnswers? = null,
    @field:Valid val checks: List<AmlCheck>? = null,
    @field:Valid val owners: List<BeneficialOwner>? = null,
    @field:Valid val documents: List<AmlDocumentRef>? = null,
    val preparedBy: String? = null,
    val submittedAt: Instant? = null,
    val approvedBy: String? = null,
    val approvedAt: Instant? = null,
    val lastReview: LocalDate? = null,
    val nextReview: LocalDate? = null,
    val keepUntil: LocalDate? = null,
    @field:Valid val retention: AmlRetention? = null,
    @field:Valid val hold: AmlHold? = null,
    @field:Size(max = 500) val note: String? = null,
)

/** `AmlRound`: an earlier review round, as the file stood when it closed (read only). */
data class AmlRoundView(
    @field:NotNull val round: Int,
    @field:NotNull val closedAt: Instant,
    @field:NotNull val closedBy: String,
    @field:NotNull val data: AmlFileData,
)

/** `AmlRounds`: the closed rounds of a file, newest first. */
data class AmlRoundList(
    @field:NotNull val items: List<AmlRoundView>,
)
