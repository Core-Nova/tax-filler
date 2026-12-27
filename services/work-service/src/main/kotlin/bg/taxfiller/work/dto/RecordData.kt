package bg.taxfiller.work.dto

import bg.taxfiller.records.RecordLock
import com.fasterxml.jackson.annotation.JsonInclude
import com.fasterxml.jackson.databind.JsonNode
import jakarta.validation.Valid
import jakarta.validation.constraints.DecimalMin
import jakarta.validation.constraints.Digits
import jakarta.validation.constraints.Max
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

/** `Money`: a decimal amount as a string with its currency (the currency of the period's year, `currency-since`, CY06). */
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
 * `file`; [spentHours] and [documents] by later slices; [coveredFor] by the system (AF05, the member who was away).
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
    /** AF36: the engagement's money budget for the period, in the currency of the period's year; alerts at 80 and 100 per cent of priced time. */
    @field:Valid val budgetAmount: MoneyData? = null,
    val billingHold: Boolean? = null,
    val coveredFor: UUID? = null,
    /** AF59 (server): the return's case (filing-service) of a personal return job. */
    val caseId: UUID? = null,
    /** AF59 (server): why the job may not start yet (`aml`: the client is still a prospect at signing). */
    @field:Size(max = 5) val holds: List<String>? = null,
    /** TX04 (server): the job template it was made from. */
    val templateId: UUID? = null,
)

/** `TaskData`: a to-do, of a client group (and entity, job) or of the firm when [clientId] is left out; [coveredFor] is the system's (AF05). */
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
    @field:Pattern(regexp = "[a-z]+:[a-z-]+:[0-9a-f-]{36}") val sourceRef: String? = null,
    val coveredFor: UUID? = null,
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

/**
 * `RequestItem`: one line asked for; [id], [received] and [documentId] are set by the server. [kind] is the firm-file
 * kind a file for the line is stored as (AF09: the answer to AF12 sorting), [period] the month or year it is about,
 * [note] a hint for the client; a line is [required] unless it says `false` (the request is complete when every
 * required line has a file).
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class RequestItem(
    val id: UUID? = null,
    @field:NotBlank @field:Size(max = 200) val title: String? = null,
    @field:Pattern(regexp = "^(sales_invoices|purchase_invoices|bank_statements|payroll|contracts|nra_letters|filings|other)$") val kind:
        String? = null,
    @field:Pattern(regexp = "^[0-9]{4}(-(0[1-9]|1[0-2]|Q[1-4]))?$") val period: String? = null,
    @field:Size(max = 500) val note: String? = null,
    val required: Boolean? = null,
    val received: Boolean? = null,
    val documentId: UUID? = null,
    /** AF58 (server): the line's state; `received` stays as `sent` or `accepted`. */
    @field:Pattern(regexp = "needed|not_available_yet|dont_have|sent|accepted|rejected|withdrawn") val state: String? = null,
    /** AF58 (server): the rule-pack document type and which of its `count` this is; null for a line the firm added. */
    @field:Size(max = 60) val docType: String? = null,
    @field:Min(1) val copy: Int? = null,
    @field:Pattern(regexp = "rules|firm") val source: String? = null,
    val why: Map<String, String>? = null,
    val where: Map<String, String>? = null,
    val availableFrom: LocalDate? = null,
    @field:Size(max = 500) val stateNote: String? = null,
    @field:Valid val rejectReason: RejectReason? = null,
    @field:Size(max = 40) val portalKind: String? = null,
)

/** AF58: why the firm sent a file back; shown to the client, never in a notice. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class RejectReason(
    @field:NotBlank @field:Pattern(regexp = "unreadable|wrong_document|wrong_year|incomplete|other") val code: String? = null,
    @field:Size(max = 500) val note: String? = null,
)

/**
 * `RequestData`: documents or answers asked of a client group, optionally for some of its companies and a job.
 * [channels] are `portal`, `email`, `viber`, `sms`; [reminders] counts `/remind` (server). AF09 (server): [sentOn] is the day
 * the request went out (made or reopened), [autoReminders] the scheduled reminders sent since, [lastReminderOn] the
 * day the client was last reminded (scheduled or by hand).
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class RequestData(
    @field:Size(max = 200) val title: String? = null,
    @field:NotNull val clientId: UUID? = null,
    @field:Size(max = 50) val entityIds: List<UUID>? = null,
    val jobId: UUID? = null,
    val due: LocalDate? = null,
    @field:Size(max = 4) val channels: List<String>? = null,
    @field:Min(0) val reminders: Int? = null,
    val sentOn: LocalDate? = null,
    @field:Min(0) val autoReminders: Int? = null,
    val lastReminderOn: LocalDate? = null,
    /** AF58 (server): `return` for the one request of a firm client's return, synced from filing; absent is general. */
    @field:Pattern(regexp = "return|general") val kind: String? = null,
    /** AF58 (server): the return's case (filing-service). */
    val caseId: UUID? = null,
    /** TX04 (server): the job template whose document list this is. */
    val templateId: UUID? = null,
    @field:NotNull @field:Size(min = 1, max = 100) @field:Valid val items: List<RequestItem>? = null,
)

/** `ItemReceivedInput`: the stored document that satisfies the item, when there is one. */
data class ItemReceivedInput(
    val documentId: UUID? = null,
)

/** `MeetingData`: a meeting with a client group, optionally in a member's booking slot. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class MeetingData(
    @field:NotBlank @field:Size(max = 200) val title: String? = null,
    @field:NotNull val clientId: UUID? = null,
    val hostId: UUID? = null,
    @field:NotNull val start: Instant? = null,
    val end: Instant? = null,
    @field:Pattern(regexp = "office|video|phone|client_site") val place: String? = null,
    val slotId: UUID? = null,
    @field:Size(max = 4000) val notes: String? = null,
)

/** `SlotData`: a member's bookable time; [meetingId] is set by the server when a meeting books it. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class SlotData(
    @field:NotNull val memberId: UUID? = null,
    @field:NotNull val start: Instant? = null,
    @field:NotNull val end: Instant? = null,
    @field:Pattern(regexp = "office|video|phone") val place: String? = null,
    val meetingId: UUID? = null,
)

/** `NraLetterData`: a letter from the NRA about a company, its reply owner and due date; [partnerApprovedBy] by the server. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class NraLetterData(
    @field:NotBlank @field:Size(max = 200) val title: String? = null,
    @field:NotNull val entityId: UUID? = null,
    @field:NotNull val clientId: UUID? = null,
    @field:NotNull val due: LocalDate? = null,
    val ownerId: UUID? = null,
    @field:Pattern(regexp = "email|post|portal") val receivedVia: String? = null,
    val documentId: UUID? = null,
    @field:Size(max = 60) val nraReference: String? = null,
    val partnerApprovedBy: UUID? = null,
)

/** `ApprovalData`: the client is asked to approve a job's work; [question], [answeredAt] and [reminders] by the server. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class ApprovalData(
    @field:NotNull val jobId: UUID? = null,
    @field:NotNull val clientId: UUID? = null,
    val entityId: UUID? = null,
    @field:Size(max = 200) val title: String? = null,
    @field:Size(max = 50) val documentIds: List<UUID>? = null,
    @field:Size(max = 1000) val question: String? = null,
    val answeredAt: Instant? = null,
    @field:Min(0) val reminders: Int? = null,
    /** AF60 (server): the return's case when the approval follows filing's `case.awaiting_approval`. */
    val caseId: UUID? = null,
)

/** `ApprovalAnswer`: the client approves, or asks [question] (required then). */
data class ApprovalAnswer(
    @field:NotBlank @field:Pattern(regexp = "approve|question") val answer: String? = null,
    @field:Size(max = 1000) val question: String? = null,
)

/** `DeadlineData`: an obligation of a company or person due on [due]; [generated] is set by `/deadlines/generate`. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class DeadlineData(
    @field:NotNull val entityId: UUID? = null,
    val clientId: UUID? = null,
    @field:NotBlank @field:Pattern(regexp = "^[a-z][a-z0-9_-]{0,59}$") val ruleKey: String? = null,
    @field:Min(2000) @field:Max(2100) val year: Int? = null,
    @field:Size(max = 20) val period: String? = null,
    @field:Size(max = 200) val title: String? = null,
    @field:NotNull val due: LocalDate? = null,
    val jobId: UUID? = null,
    val generated: Boolean? = null,
    /** TX30 (server): the date of the act when a day off moved it to [due]; set by generation only. */
    val statutoryDue: LocalDate? = null,
    /** TX14 (server): the registration whose date it is. */
    val registrationId: UUID? = null,
    /** The pack's fine upper bound, its currency, article and verify flag (AF42, `firm.penalty_risk`); set by generation only. */
    val penaltyMax: String? = null,
    val penaltyCurrency: String? = null,
    val penaltyRef: String? = null,
    val penaltyVerify: Boolean? = null,
    /** Computed when read (`PenaltyRisk.score`); never stored or accepted. */
    val riskScore: String? = null,
)

/** `TimeEntryData`: [minutes] a member spent on [date]; [week] (ISO week of the date) and [source] (`manual`, `timer`) are set by the server. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class TimeEntryData(
    @field:NotNull val memberId: UUID? = null,
    val jobId: UUID? = null,
    val taskId: UUID? = null,
    val clientId: UUID? = null,
    @field:NotNull val date: LocalDate? = null,
    @field:NotNull @field:Min(1) @field:Max(1440) val minutes: Int? = null,
    val billable: Boolean? = null,
    @field:Size(max = 200) val note: String? = null,
    val week: String? = null,
    val source: String? = null,
)

/** `TimesheetData`: one member's ISO week; totals and entry ids are counted from the entries when it is read. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class TimesheetData(
    val memberId: UUID? = null,
    val week: String? = null,
    val totalMinutes: Int? = null,
    val billableMinutes: Int? = null,
    val entryIds: List<UUID>? = null,
    val submittedAt: Instant? = null,
    val approvedBy: UUID? = null,
)

/** The event an automation waits for, and how many days after it the conditions are checked. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class AutomationTrigger(
    @field:NotBlank @field:Size(max = 60) val event: String? = null,
    @field:Min(0) @field:Max(365) val afterDays: Int? = null,
)

/** One condition on a field of the event: [op] `eq`, `ne`, `in` (a list), `gte`, `lte`. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class AutomationCondition(
    @field:NotBlank @field:Pattern(regexp = "^[a-zA-Z][a-zA-Z0-9]{0,39}$") val field: String? = null,
    @field:NotBlank @field:Pattern(regexp = "eq|ne|in|gte|lte") val op: String? = null,
    @field:NotNull val value: JsonNode? = null,
)

/** The command an automation issues and its parameters (checked per command by the service). */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class AutomationAction(
    @field:NotBlank @field:Size(max = 60) val command: String? = null,
    val params: Map<String, Any?>? = null,
)

/** `AutomationData`: when [trigger] happens and every condition holds, issue [action]; again every [repeatEveryDays]. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class AutomationData(
    @field:NotBlank @field:Size(max = 120) val name: String? = null,
    @field:NotNull @field:Valid val trigger: AutomationTrigger? = null,
    @field:Size(max = 10) @field:Valid val conditions: List<AutomationCondition>? = null,
    @field:NotNull @field:Valid val action: AutomationAction? = null,
    @field:Min(1) @field:Max(365) val repeatEveryDays: Int? = null,
)

/** `GenerateResult`: deadlines made for [year], those that already existed and those somebody has to decide on (TX02). */
data class GenerateResult(
    val year: Int,
    val created: Int,
    val existing: Int,
    val conditional: List<ConditionalDeadline>,
)

/** A deadline an entity may have: the pack asks a fact this service does not have, or it is optional or comes once. */
data class ConditionalDeadline(
    val entityId: UUID,
    val clientId: UUID,
    val ruleKey: String,
    val conditions: List<ConditionalDeadlineCondition>,
    val optional: Boolean,
    val once: Boolean,
    val periods: List<ConditionalDeadlinePeriod>,
    val notApplicable: Boolean,
)

/** `DeadlineDecisionInput` (TX31): whether the open deadline [ruleKey] of [entityId] does not apply in [year]. */
data class DeadlineDecisionInput(
    @field:NotNull val entityId: UUID? = null,
    @field:NotBlank @field:Pattern(regexp = "^[a-z][a-z0-9_-]{0,59}$") val ruleKey: String? = null,
    @field:NotNull @field:Min(2020) @field:Max(2100) val year: Int? = null,
    @field:NotNull val notApplicable: Boolean? = null,
)

/** An open condition of the rule pack: a fact of its closed list, a comparison and a value. */
data class ConditionalDeadlineCondition(
    val fact: String,
    val op: String,
    val value: String,
)

/** One period of a [ConditionalDeadline] and the rule pack's statutory date. */
data class ConditionalDeadlinePeriod(
    val period: String?,
    val due: LocalDate,
)

/** One row of `CapacityReport`: a member's ISO week, hours available (after absences) and hours planned. */
data class CapacityRow(
    val memberId: UUID,
    val week: String,
    val capacityHours: BigDecimal,
    val plannedHours: BigDecimal,
    val absenceHours: BigDecimal,
)

/** `CapacityReport`. */
data class CapacityReport(
    val rows: List<CapacityRow>,
)

/** `CommentInput`: the note of a send-back, kept in the history. */
data class CommentInput(
    @field:Size(max = 500) val comment: String? = null,
)
