package bg.taxfiller.billing.model

import bg.taxfiller.messaging.BillingEvents
import bg.taxfiller.records.LockReason
import bg.taxfiller.records.RecordLifecycle
import bg.taxfiller.records.RecordLock
import bg.taxfiller.records.StateMachine
import bg.taxfiller.records.Tone
import bg.taxfiller.records.Transition
import java.util.UUID

/**
 * One billing record type: where it is stored, its state machine, who may change it. A new type is a new
 * implementation registered in [RecordKinds], never a new branch in the services.
 */
interface RecordKind {
    /** The record `type` on the wire, in history lines and in `@Requires` (`invoice`, `extra_work`). */
    val type: String

    /** Its table (one of [RecordTables.ALL]). */
    val table: String

    val machine: StateMachine<TransitionContext>
    val initialStatus: String

    /** Catalogue key needed to create, edit and delete it. */
    val writePermission: String

    /** Fields the server fills; ignored when a client sends them. */
    val readOnlyFields: Set<String> get() = emptySet()

    /** `sort` field names its list accepts. */
    val sortKeys: Set<String>

    /** The client group [record] belongs to, as the decision function sees it. */
    fun clientOf(record: StoredRecord): UUID? = record.clientId

    /** Why the record itself no longer changes (its own status), or null. */
    fun ownLock(record: StoredRecord): RecordLock? = null

    /** The moves the service makes outside `/transitions` (none in billing: invoices and extra work move only by [machine]). */
    val otherMoves: List<StateMachine<TransitionContext>> get() = emptyList()

    /** The lifecycle `GET /v1/record-kinds` serves (AF52): the machine as enforced. */
    fun lifecycle(): RecordLifecycle = machine.lifecycle(initialStatus, otherMoves)

    /** Whether its moves go on while [ownLock] holds (an issued invoice is still credited). */
    val movesWhenLocked: Boolean get() = false
}

/** The tables of the record types; repositories accept no other names. */
object RecordTables {
    const val INVOICE = "invoice"
    const val EXTRA_WORK = "extra_work"
    val ALL = setOf(INVOICE, EXTRA_WORK)
}

/** Catalogue keys used here (contracts/permissions/catalogue.yaml). */
object BillingPermissions {
    const val INVOICE_READ = "invoice.read"
    const val INVOICE_ISSUE = "invoice.issue"
    const val INVOICE_CREDIT = "invoice.credit"
    const val CLIENT_RESTRICTED_READ = "client.restricted.read"
    const val PORTAL_READ = "portal.read"
    const val PORTAL_PAY = "portal.pay"
}

/** Whether the system itself makes the move: [Transition.automatic] moves are refused to members (`permission_missing`). */
internal fun isSystem(context: TransitionContext): Boolean = context.caller.principal == null

/**
 * Invoice or credit note of a client group (demo `LIFE.inv`): draft → issued (`issue`: numbered, dated, locked with
 * `invoice_issued`) → credited (`credit`, with a reason: a credit note is issued for it). Payments move it by the
 * system only: issued → partial (`pay_part`), issued, partial or overdue → paid (`pay`); the overdue sweep moves an
 * unpaid one issued or partial → overdue (`overdue`). A part paid, paid or overdue invoice is credited the same way (V50:
 * `credit` takes all that is not credited yet; a note in part leaves the status, or settles what is open). Only a draft
 * changes; an issued invoice still moves. A credit note is made issued and never moves; a debit note is made issued and
 * then moves like an invoice.
 */
object InvoiceKind : RecordKind {
    const val DRAFT = "draft"
    const val ISSUED = "issued"
    const val PARTIAL = "partial"
    const val PAID = "paid"
    const val OVERDUE = "overdue"
    const val CREDITED = "credited"

    const val KIND = "kind"
    const val KIND_INVOICE = "invoice"
    const val KIND_CREDIT_NOTE = "credit_note"

    /** A debit note (V50): an increase of an issued invoice; paid, reminded of and overdue on its own like an invoice. */
    const val KIND_DEBIT_NOTE = "debit_note"
    const val ENTITY_ID = "entityId"
    const val CLIENT_ID = "clientId"
    const val PERIOD = "period"
    const val CURRENCY = "currency"
    const val LINES = "lines"
    const val NET = "net"
    const val VAT = "vat"
    const val TOTAL = "total"
    const val NUMBER = "number"
    const val ISSUE_DATE = "issueDate"
    const val TAX_EVENT_DATE = "taxEventDate"
    const val DUE_DATE = "dueDate"
    const val ISSUED_BY = "issuedBy"
    const val CREDIT_OF = "creditOf"
    const val CREDITED_BY = "creditedBy"
    const val CREDIT_REASON = "creditReason"
    const val PAID_AMOUNT = "paid"
    const val PAID_ON = "paidOn"
    const val NOTE = "note"
    const val REASON = "reason"

    // V50: the parties and the figures frozen on issue, and an invoice's notes
    const val ISSUER = "issuer"
    const val RECIPIENT = "recipient"

    /** The figures a document had before it was put in the currency of its issue date (also on each of its lines). */
    const val ORIGINAL = "original"
    const val WARNINGS = "warnings"

    /** The warning on a document issued later after its tax event than the law allows. */
    const val ISSUED_LATE = "issued_late"
    const val CREDITED_AMOUNT = "credited"
    const val CREDITED_LINES = "creditedLines"
    const val CREDIT_NOTE_IDS = "creditNoteIds"
    const val DEBIT_NOTE_IDS = "debitNoteIds"
    const val DEBIT_OF = "debitOf"
    const val INVOICE_REF = "invoiceRef"
    const val NOTE_REASON = "noteReason"

    const val ISSUE = "issue"
    const val CREDIT = "credit"
    const val PAY_PART = "pay_part"
    const val PAY = "pay"
    const val MARK_OVERDUE = "overdue"

    /** What makes the automatic moves (AF52): a payment taken, and the overdue sweep. */
    const val PAYMENT_RECORDED = "payment.recorded"
    const val OVERDUE_SWEEP = "overdue_sweep"

    /** Statuses a payment is taken in (and a reminder or a checkout made for). */
    val PAYABLE = setOf(ISSUED, PARTIAL, OVERDUE)

    override val type = "invoice"
    override val table = RecordTables.INVOICE
    override val initialStatus = DRAFT
    override val writePermission = BillingPermissions.INVOICE_ISSUE
    override val movesWhenLocked = true
    override val readOnlyFields =
        setOf(KIND, CURRENCY, NET, VAT, TOTAL, NUMBER, ISSUE_DATE, ISSUED_BY, CREDIT_OF, CREDITED_BY, CREDIT_REASON, PAID_AMOUNT, PAID_ON) +
            setOf(ISSUER, ORIGINAL, WARNINGS, CREDITED_AMOUNT, CREDITED_LINES, CREDIT_NOTE_IDS, DEBIT_NOTE_IDS, DEBIT_OF, INVOICE_REF) +
            NOTE_REASON
    override val sortKeys = setOf("createdAt", "updatedAt", "status", "number", "issueDate", "dueDate", "period")

    override val machine =
        StateMachine<TransitionContext>(
            type,
            mapOf(
                DRAFT to Tone.NEUTRAL,
                ISSUED to Tone.INFO,
                PARTIAL to Tone.WARNING,
                PAID to Tone.SUCCESS,
                OVERDUE to Tone.DANGER,
                CREDITED to Tone.NEUTRAL,
            ),
            listOf(
                Transition(ISSUE, setOf(DRAFT), ISSUED, BillingPermissions.INVOICE_ISSUE),
                Transition(CREDIT, PAYABLE + PAID, CREDITED, BillingPermissions.INVOICE_CREDIT, listOf(REASON)),
                Transition(PAY_PART, setOf(ISSUED), PARTIAL, BillingPermissions.INVOICE_ISSUE, automatic = PAYMENT_RECORDED),
                Transition(PAY, PAYABLE, PAID, BillingPermissions.INVOICE_ISSUE, automatic = PAYMENT_RECORDED),
                Transition(MARK_OVERDUE, setOf(ISSUED, PARTIAL), OVERDUE, BillingPermissions.INVOICE_ISSUE, automatic = OVERDUE_SWEEP),
            ),
            isSystem = ::isSystem,
        )

    override fun ownLock(record: StoredRecord): RecordLock? =
        if (record.status == DRAFT) null else RecordLock(LockReason.INVOICE_ISSUED, record.updatedAt)

    /** Whether [record] is a credit note (it never moves). */
    fun isCreditNote(record: StoredRecord): Boolean = record.data.path(KIND).asText() == KIND_CREDIT_NOTE

    /** Whether [record] is an invoice that takes payments now or debit note that takes payments now (issued, part paid or overdue; never a credit note). */
    fun isPayable(record: StoredRecord): Boolean = record.status in PAYABLE && !isCreditNote(record)
}

/**
 * Extra work of a client group (demo `EXTRA`, "Unbilled extra work"): open → written_off (`writeoff`, with an optional
 * reason) → open (`reopen`), both `invoice.credit`. An issued invoice that carries it moves it to billed (`bill`, the
 * system only), and crediting that invoice moves it back to open (`unbill`, the system only). Billed work no longer
 * changes (`invoice_issued`).
 */
object ExtraWorkKind : RecordKind {
    const val OPEN = "open"
    const val BILLED = "billed"
    const val WRITTEN_OFF = "written_off"

    const val CLIENT_ID = "clientId"
    const val DESCRIPTION = "description"
    const val WORK_DATE = "workDate"
    const val AMOUNT = "amount"
    const val INVOICE_ID = "invoiceId"
    const val REASON = "reason"

    const val WRITEOFF = "writeoff"
    const val REOPEN = "reopen"
    const val BILL = "bill"
    const val UNBILL = "unbill"

    override val type = "extra_work"
    override val table = RecordTables.EXTRA_WORK
    override val initialStatus = OPEN
    override val writePermission = BillingPermissions.INVOICE_ISSUE
    override val movesWhenLocked = true
    override val readOnlyFields = setOf(INVOICE_ID)
    override val sortKeys = setOf("createdAt", "updatedAt", "status", "workDate")

    override val machine =
        StateMachine<TransitionContext>(
            type,
            mapOf(OPEN to Tone.WARNING, BILLED to Tone.SUCCESS, WRITTEN_OFF to Tone.NEUTRAL),
            listOf(
                Transition(WRITEOFF, setOf(OPEN), WRITTEN_OFF, BillingPermissions.INVOICE_CREDIT, listOf(REASON)),
                Transition(REOPEN, setOf(WRITTEN_OFF), OPEN, BillingPermissions.INVOICE_CREDIT),
                Transition(BILL, setOf(OPEN), BILLED, BillingPermissions.INVOICE_ISSUE, automatic = BillingEvents.FIRM_INVOICE_ISSUED),
                Transition(UNBILL, setOf(BILLED), OPEN, BillingPermissions.INVOICE_ISSUE, automatic = BillingEvents.FIRM_INVOICE_CREDITED),
            ),
            isSystem = ::isSystem,
        )

    override fun ownLock(record: StoredRecord): RecordLock? =
        if (record.status == BILLED) RecordLock(LockReason.INVOICE_ISSUED, record.updatedAt) else null
}

/** Every record type of the service, by type key (the `resource` of `@Requires`). */
class RecordKinds(
    kinds: List<RecordKind>,
) {
    private val byType = kinds.associateBy { it.type }

    /** Every kind, in registration order. */
    val all: List<RecordKind> = kinds

    fun of(type: String): RecordKind? = byType[type]

    companion object {
        val ALL = RecordKinds(listOf(InvoiceKind, ExtraWorkKind))
    }
}
