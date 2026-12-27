package bg.taxfiller.records

import com.fasterxml.jackson.annotation.JsonInclude
import com.fasterxml.jackson.annotation.JsonValue
import java.time.Instant
import java.util.UUID

/** How a status reads at a glance (contract `Status.tone`). */
enum class Tone(
    @get:JsonValue val key: String,
) {
    NEUTRAL("neutral"),
    INFO("info"),
    SUCCESS("success"),
    WARNING("warning"),
    DANGER("danger"),
}

/** A record's state. Services send the [key] only; the BFF adds the label from its copy catalogue. */
data class RecordStatus(
    val key: String,
    val tone: Tone,
)

enum class ActionKind(
    @get:JsonValue val key: String,
) {
    TRANSITION("transition"),
    EDIT("edit"),
    DELETE("delete"),
    COMMAND("command"),
}

/** Something the caller may do to the record now; the server decides, the client never hard-codes guards. */
@JsonInclude(JsonInclude.Include.NON_EMPTY)
data class RecordAction(
    val key: String,
    val kind: ActionKind,
    val to: String? = null,
    val input: List<String> = emptyList(),
)

/** Why a record no longer changes (contract `LockReason`, an open list). */
enum class LockReason(
    @get:JsonValue val key: String,
) {
    INVOICE_ISSUED("invoice_issued"),
    PROPOSAL_SENT("proposal_sent"),
    PROPOSAL_SIGNED("proposal_signed"),
    JOB_FILED("job_filed"),
    MAIL_SENT("mail_sent"),
    TIMESHEET_SUBMITTED("timesheet_submitted"),
    CLIENT_FORMER("client_former"),
    FILE_BOOKED("file_booked"),

    /** An AML file sent for approval (compliance-service). */
    AML_SUBMITTED("aml_submitted"),

    /** An approved AML file; a new review round reopens it (`rereview`). */
    AML_APPROVED("aml_approved"),

    /** A rejected AML file; the client group needs a new file. */
    AML_REJECTED("aml_rejected"),

    /** A VAT month that was checked: its ledgers change again after `back_to_open` (accounting-service). */
    VAT_PERIOD_CHECKED("vat_period_checked"),

    /** A closed or filed VAT month; reopening it needs a reason. */
    VAT_PERIOD_CLOSED("vat_period_closed"),

    /** A payroll month that was checked: it changes again after `back_to_open` (accounting-service). */
    PAYROLL_RUN_CHECKED("payroll_run_checked"),

    /** A closed or filed payroll month; reopening it needs a reason. */
    PAYROLL_RUN_CLOSED("payroll_run_closed"),

    /** A posted journal entry; a mistake is taken back with a reversing entry (accounting-service). */
    JOURNAL_ENTRY_POSTED("journal_entry_posted"),

    /** A month or year of the books, or a later one, that was checked: nothing dated in it is written until `back_to_open`. */
    BOOKS_CHECKED("books_checked"),

    /** A closed month or year of the books, or a later one; reopening it needs a reason. */
    BOOKS_CLOSED("books_closed"),

    /** A company's tax year that was checked: it changes again after `back_to_open` (accounting-service). */
    CORPORATE_YEAR_CHECKED("corporate_year_checked"),

    /** A closed or filed tax year; reopening it needs a reason. */
    CORPORATE_YEAR_CLOSED("corporate_year_closed"),
}

data class RecordLock(
    val reason: LockReason,
    val since: Instant? = null,
)

/**
 * Every firm record on the wire (contract `RecordEnvelope`): [data] is the record's own fields, [version] goes back in
 * `If-Match`, [actions] are what this caller may do now, [lock] says why it no longer changes.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class RecordEnvelope<D>(
    val id: UUID,
    val type: String,
    val version: Int,
    val firmId: UUID,
    val data: D,
    val status: RecordStatus,
    val actions: List<RecordAction>,
    @get:JsonInclude(JsonInclude.Include.ALWAYS) val lock: RecordLock?,
    val links: Map<String, String>? = null,
    val createdAt: Instant? = null,
    val updatedAt: Instant? = null,
)

/** A page of records; [counts] (records per status key) only on the first page. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class RecordPage<D>(
    val items: List<RecordEnvelope<D>>,
    @get:JsonInclude(JsonInclude.Include.ALWAYS) val nextCursor: String?,
    val counts: Map<String, Int>? = null,
)
