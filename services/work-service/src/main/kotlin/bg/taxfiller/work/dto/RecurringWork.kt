package bg.taxfiller.work.dto

import com.fasterxml.jackson.annotation.JsonInclude
import jakarta.validation.Valid
import jakarta.validation.constraints.Max
import jakarta.validation.constraints.Min
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.NotEmpty
import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size
import java.time.LocalDate
import java.util.UUID

/** One task of a job template: made on every generated job, due [dueOffsetDays] from the job's due date (negative: before). */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class JobTemplateTask(
    @field:NotBlank @field:Size(max = 200) val title: String? = null,
    @field:Min(-366) @field:Max(366) val dueOffsetDays: Int? = null,
    @field:Pattern(regexp = "normal|urgent") val priority: String? = null,
)

/** One document a job template asks the client for (TX04): [docType] of the document catalogue, kept as a file of [kind]. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class JobTemplateRequestItem(
    @field:NotBlank @field:Size(max = 200) val title: String? = null,
    @field:Pattern(regexp = "^[a-z][a-z0-9_]{0,59}$") val docType: String? = null,
    @field:Pattern(regexp = "^(sales_invoices|purchase_invoices|bank_statements|payroll|contracts|nra_letters|filings|other)$") val kind:
        String? = null,
    val required: Boolean? = null,
    @field:Size(max = 500) val note: String? = null,
)

/**
 * `JobTemplateData` (AF08): recurring work of a catalogue service ([serviceKey]) every month, quarter or year
 * ([recurrence]). The due date of each period is the compliance calendar's date of [dueRule] (a `ruleKey` of the rule
 * pack's `deadlines` section), or, for work no rule sets, [dueDaysAfterPeriod] days after the period ends (exactly one
 * of the two). `once` and `event` (TX04) are started for a client on a date, which is what the days count from. Jobs are made [leadDays] ahead of their due date, each with the [checklist] steps and the [tasks].
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class JobTemplateData(
    @field:NotBlank @field:Size(max = 120) val name: String? = null,
    @field:NotNull @field:Pattern(regexp = "^[a-z][a-z0-9_-]{0,39}$") val serviceKey: String? = null,
    @field:NotNull @field:Pattern(regexp = "monthly|quarterly|yearly|once|event") val recurrence: String? = null,
    @field:Pattern(regexp = "^[a-z][a-z0-9_]{0,59}$") val dueRule: String? = null,
    @field:Min(0) @field:Max(366) val dueDaysAfterPeriod: Int? = null,
    @field:Min(1) @field:Max(366) val leadDays: Int? = null,
    @field:Size(max = 50) val checklist: List<String>? = null,
    @field:Size(max = 50) @field:Valid val tasks: List<JobTemplateTask>? = null,
    /** TX04: the documents asked from the client in one step, wanted [requestDaysBefore] days before the job's due date. */
    @field:Size(max = 100) @field:Valid val requestItems: List<JobTemplateRequestItem>? = null,
    @field:Min(0) @field:Max(366) val requestDaysBefore: Int? = null,
    /** TX04: who usually prepares it, what review it needs and whether the client approves: shown to the team, enforced by nobody. */
    @field:Pattern(regexp = "assistant|accountant|partner|reception") val preparedBy: String? = null,
    @field:Pattern(regexp = "none|second_person|accountant|partner") val review: String? = null,
    val clientApproves: Boolean? = null,
    /** TX04 (server): the deadline rule used instead of [dueDaysAfterPeriod] as soon as a rule pack holds it. */
    val pendingDueRule: String? = null,
)

/** `GET /v1/job-templates`. */
data class JobTemplateListParams(
    val status: String? = null,
    val q: String? = null,
    val sort: String? = null,
    val limit: Int? = null,
    val cursor: String? = null,
)

/** Body of `POST /v1/job-templates/seed` (TX04): the chosen catalogue keys and the language of the texts (default `bg`). */
data class JobTemplateSeedRequest(
    @field:NotEmpty @field:Size(max = 100) val keys: List<String>? = null,
    @field:Pattern(regexp = "bg|en") val language: String? = null,
)

/** A job template made by a seed. */
data class SeededJobTemplate(
    val id: UUID,
    val serviceKey: String,
    val name: String,
)

/** A template whose [dueRule] no rule pack holds yet: it counts [dueDaysAfterPeriod] until one does. */
data class DueRuleFallback(
    val serviceKey: String,
    val dueRule: String,
    val dueDaysAfterPeriod: Int,
)

/** `JobTemplateSeedResult`: the templates made, the services that had one already, and the rules not known yet. */
data class JobTemplateSeedResult(
    val created: List<SeededJobTemplate>,
    val skipped: List<String>,
    val ruleFallbacks: List<DueRuleFallback>,
)

/** Body of `POST /v1/job-templates/{id}/start` (TX04): [date] is the day the work begins (`once`) or the event happened (`event`). */
data class StartJobRequest(
    @field:NotNull val clientId: UUID? = null,
    @field:NotNull val entityId: UUID? = null,
    @field:NotNull val date: LocalDate? = null,
    val engagementId: UUID? = null,
    val sendRequest: Boolean? = null,
)

/** Body of `POST /v1/jobs/{id}/document-request` (TX04), optional: the day the documents are wanted by. */
data class JobDocumentRequest(
    val due: LocalDate? = null,
)

/** The job started, where its due date comes from (`rule`, `days`, `none`) and the document request sent with it. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class StartedJobResult(
    val jobId: UUID,
    val due: LocalDate? = null,
    val dueSource: String,
    val requestId: UUID? = null,
)

/** `RecurringGenerateResult`: what a generation as of [asOf] made. */
data class RecurringGenerateResult(
    val asOf: LocalDate,
    val created: Int,
    val existing: Int,
    val templates: Int,
    val missingRules: List<String>,
)
