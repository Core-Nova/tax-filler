package bg.taxfiller.work.dto

import com.fasterxml.jackson.annotation.JsonInclude
import jakarta.validation.Valid
import jakarta.validation.constraints.Max
import jakarta.validation.constraints.Min
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size
import java.time.LocalDate

/** One task of a job template: made on every generated job, due [dueOffsetDays] from the job's due date (negative: before). */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class JobTemplateTask(
    @field:NotBlank @field:Size(max = 200) val title: String? = null,
    @field:Min(-366) @field:Max(366) val dueOffsetDays: Int? = null,
    @field:Pattern(regexp = "normal|urgent") val priority: String? = null,
)

/**
 * `JobTemplateData` (AF08): recurring work of a catalogue service ([serviceKey]) every month, quarter or year
 * ([recurrence]). The due date of each period is the compliance calendar's date of [dueRule] (a `ruleKey` of the rule
 * pack's `deadlines` section), or, for work no rule sets, [dueDaysAfterPeriod] days after the period ends (exactly one
 * of the two). Jobs are made [leadDays] ahead of their due date, each with the [checklist] steps and the [tasks].
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class JobTemplateData(
    @field:NotBlank @field:Size(max = 120) val name: String? = null,
    @field:NotNull @field:Pattern(regexp = "^[a-z][a-z0-9_-]{0,39}$") val serviceKey: String? = null,
    @field:NotNull @field:Pattern(regexp = "monthly|quarterly|yearly") val recurrence: String? = null,
    @field:Pattern(regexp = "^[a-z][a-z0-9_]{0,59}$") val dueRule: String? = null,
    @field:Min(0) @field:Max(366) val dueDaysAfterPeriod: Int? = null,
    @field:Min(1) @field:Max(366) val leadDays: Int? = null,
    @field:Size(max = 50) val checklist: List<String>? = null,
    @field:Size(max = 50) @field:Valid val tasks: List<JobTemplateTask>? = null,
)

/** `GET /v1/job-templates`. */
data class JobTemplateListParams(
    val status: String? = null,
    val q: String? = null,
    val sort: String? = null,
    val limit: Int? = null,
    val cursor: String? = null,
)

/** `RecurringGenerateResult`: what a generation as of [asOf] made. */
data class RecurringGenerateResult(
    val asOf: LocalDate,
    val created: Int,
    val existing: Int,
    val templates: Int,
    val missingRules: List<String>,
)
