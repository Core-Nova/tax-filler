package bg.taxfiller.work.dto

import bg.taxfiller.records.RecordLock
import com.fasterxml.jackson.annotation.JsonInclude
import jakarta.validation.Valid
import jakarta.validation.constraints.DecimalMin
import jakarta.validation.constraints.Digits
import jakarta.validation.constraints.Min
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size
import java.math.BigDecimal
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

// The `*Data` schemas of contracts/openapi/work.yaml: a create's body, an edit after the merge patch, and `data` in
// every response. Fields are nullable so a missing one is a 400 `validation_failed` naming it, not a parse error.
// Member ids are account ids (token `sub`, identity `MemberData.userId`), the ids the access checks use.

/** `Money`: a decimal amount as a string with its currency (BGN up to 2025, EUR from 2026). */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class MoneyData(
    @field:NotNull @field:Pattern(regexp = "^-?[0-9]+(\\.[0-9]{1,2})?$") val amount: String? = null,
    @field:NotNull @field:Pattern(regexp = "BGN|EUR") val currency: String? = null,
)

/** Documents received against expected (document requests fill it, slice B). */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class JobDocuments(
    @field:Min(0) val received: Int? = null,
    @field:Min(0) val expected: Int? = null,
)

/**
 * `JobData`: recurring or one-off work for a company or person of a client group. [clientId] is required here (the
 * service keeps no entity list, so the job's client decides who may see it). [nraNumber] and [filedAt] are set by
 * `file`; [spentHours] and [documents] by later slices.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class JobData(
    @field:NotBlank @field:Size(max = 200) val title: String? = null,
    @field:NotNull val entityId: UUID? = null,
    @field:NotNull val clientId: UUID? = null,
    @field:NotNull @field:Pattern(regexp = "^[a-z][a-z0-9_-]{0,39}$") val serviceKey: String? = null,
    @field:Pattern(regexp = "^[0-9]{4}(-(0[1-9]|1[0-2]|Q[1-4]|W[0-5][0-9]))?$") val period: String? = null,
    val engagementId: UUID? = null,
    val preparerId: UUID? = null,
    val reviewerId: UUID? = null,
    val due: LocalDate? = null,
    @field:DecimalMin("0") @field:Digits(integer = 5, fraction = 2) val budgetHours: BigDecimal? = null,
    @field:DecimalMin("0") val spentHours: BigDecimal? = null,
    @field:Valid val documents: JobDocuments? = null,
    @field:Size(max = 60) val nraNumber: String? = null,
    val filedAt: Instant? = null,
    @field:Valid val fee: MoneyData? = null,
)

/** `TaskData`: a to-do, of a client group (and entity, job) or of the firm when [clientId] is left out. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class TaskData(
    @field:NotBlank @field:Size(max = 200) val title: String? = null,
    val clientId: UUID? = null,
    val entityId: UUID? = null,
    val jobId: UUID? = null,
    val assigneeId: UUID? = null,
    val due: LocalDate? = null,
    @field:Pattern(regexp = "normal|urgent") val priority: String? = null,
    @field:Size(max = 80) val templateKey: String? = null,
    @field:Size(max = 2000) val note: String? = null,
    @field:Pattern(regexp = "manual|triage|template|automation") val source: String? = null,
)

/** `ChecklistItem`: one step; [doneBy] and [doneAt] are set by the server. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class ChecklistItem(
    @field:NotBlank @field:Size(max = 200) val text: String? = null,
    @field:NotNull val done: Boolean? = null,
    val doneBy: String? = null,
    val doneAt: Instant? = null,
)

/** `ChecklistInput`: the steps, replaced as a whole (tick, add, reorder). */
data class ChecklistInput(
    @field:NotNull @field:Size(max = 50) @field:Valid val items: List<ChecklistItem>? = null,
)

/** `Checklist`: the steps of a job with their own `version` (`ETag`), locked with a filed job. */
@JsonInclude(JsonInclude.Include.ALWAYS)
data class ChecklistDto(
    val jobId: UUID,
    val version: Int,
    val items: List<ChecklistItem>,
    val lock: RecordLock?,
)
