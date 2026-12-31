package bg.taxfiller.billing.service

import bg.taxfiller.billing.event.BillingEventRecorder
import bg.taxfiller.billing.event.InvoiceFacts
import bg.taxfiller.billing.model.Caller
import bg.taxfiller.billing.model.CreditAsk
import bg.taxfiller.billing.model.CreditPlan
import bg.taxfiller.billing.model.FirmSettings
import bg.taxfiller.billing.model.InvoiceKind
import bg.taxfiller.billing.model.RecordView
import bg.taxfiller.billing.model.StoredRecord
import bg.taxfiller.billing.model.ValidationFailedException
import bg.taxfiller.messaging.BillingEvents
import bg.taxfiller.records.IfMatch
import bg.taxfiller.records.StoredAnswer
import bg.taxfiller.records.TransitionNotAllowedException
import bg.taxfiller.web.NotFoundException
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ObjectNode
import java.util.UUID

/** A note asked for: the invoice at the version read, the `Idempotency-Key`, the request as sent and what it states ([input]). */
data class NoteCommand(
    val target: ChangeTarget,
    val key: UUID,
    val requestText: String,
    val input: Map<String, Any?>,
)

/** What notes are made with: the notes themselves, the invoice's side of them, and what follows a payable document's issue. */
data class NoteParts(
    val notes: InvoiceNotes,
    val transitions: RecordTransitionService,
    val settlement: InvoiceSettlement,
    val extraWork: ExtraWorkBilling,
    val lines: InvoiceLines,
    val settings: FirmSettings,
    val inputs: IssueInputs,
)

/** Whom a new note is told to: the outbox and the client's contacts who pay. */
data class NoteAnnouncements(
    val events: BillingEventRecorder,
    val issueNotice: InvoiceIssuedNotice,
)

/**
 * Credit notes in full or in part and debit notes (ЗДДС чл. 115 `[verify]`; V50), several per invoice, also for a paid
 * one. The invoice's row is locked first and its version checked, so notes at once queue and never credit more than what
 * is left. A credit note of the whole rest is the invoice's own move `credit` (`credited`, its event, its extra work
 * open again); one in part leaves the status, or settles an invoice whose payments now cover it
 * ([InvoiceSettlement.credited]). A debit note is a document of its own to be paid: numbered, due, reminded of, overdue
 * and credited like an invoice, and published as `billing.firm_invoice.issued.v1`; the invoice only names it.
 */
class InvoiceNoteService(
    core: RecordCore,
    private val parts: NoteParts,
    private val announce: NoteAnnouncements,
    private val json: ObjectMapper,
) {
    private val store = core.store
    private val transactions = core.transactions
    private val views = core.views

    /** Issues the credit note of [ask] to an invoice or debit note; [currency] is the one its amount is stated in, if any. */
    fun credit(
        command: NoteCommand,
        ask: CreditAsk,
        currency: String?,
    ): RecordView =
        once(command) { caller, document ->
            if (InvoiceKind.isCreditNote(document) || document.status !in CREDITABLE) {
                throw TransitionNotAllowedException(document.status, InvoiceKind.CREDITED)
            }
            if (currency != null && currency != parts.settlement.currencyOf(document)) {
                throw ValidationFailedException("amount.currency", "wrong_currency")
            }
            val plan = CreditPlanner.plan(document.data, ask)
            if (plan.full) creditAll(caller, document, command) else creditPart(caller, document, plan, command)
        }

    /** Issues a debit note to an invoice with the hand-written lines of [asked] (and its due date), in the invoice's currency. */
    fun debit(
        command: NoteCommand,
        asked: ObjectNode,
    ): RecordView =
        once(command) { caller, invoice ->
            val kind = invoice.data.path(InvoiceKind.KIND).asText()
            if (kind != InvoiceKind.KIND_INVOICE || invoice.status !in CREDITABLE) {
                throw TransitionNotAllowedException(invoice.status, InvoiceKind.ISSUED)
            }
            val order = order(command, UUID.randomUUID())
            val note = parts.notes.debit(caller, invoice, priced(caller, invoice, order.id, asked), order)
            parts.settlement.debited(caller, invoice, note.id, order.reason)
            val clientId = note.clientId ?: error("an invoice always has a client group")
            val facts = InvoiceFacts(note.firmId, note.id, clientId, dueDate = dateIn(note.data, InvoiceKind.DUE_DATE))
            announce.events.invoice(BillingEvents.FIRM_INVOICE_ISSUED, caller.eventActorId, facts)
            announce.issueNotice.send(caller, note)
            InvoiceSearch.upsert(announce.events, caller.eventActorId, note)
            note
        }

    /** Runs [make] with the invoice locked at the version read, once per `Idempotency-Key`; answers the note. */
    private fun once(
        command: NoteCommand,
        make: (Caller, StoredRecord) -> StoredRecord,
    ): RecordView {
        val caller = command.target.caller
        return transactions.inFirm(caller.firmId) {
            val previous = store.idempotency.previous(caller.firmId, command.key, command.requestText)
            val note =
                if (previous != null) {
                    find(caller, UUID.fromString(json.readTree(previous.body).path(ID).asText()))
                } else {
                    val row = store.reader.findForUpdate(InvoiceKind.table, caller.firmId, command.target.id) ?: throw NotFoundException()
                    val invoice = store.rows.toModel(row)
                    IfMatch.require(command.target.ifMatch, invoice.version)
                    val made = make(caller, invoice)
                    val answer = StoredAnswer(CREATED, json.writeValueAsString(mapOf(ID to made.id)))
                    store.idempotency.remember(caller.firmId, command.key, command.requestText, answer)
                    made
                }
            views.view(InvoiceKind, caller, note)
        }
    }

    private fun creditAll(
        caller: Caller,
        document: StoredRecord,
        command: NoteCommand,
    ): StoredRecord {
        val move = MoveCommand(InvoiceKind.CREDITED, command.input, command.target.ifMatch)
        val credited = parts.transitions.moveIn(InvoiceKind, caller, document, move)
        return find(caller, uuidIn(credited.data, InvoiceKind.CREDITED_BY) ?: error("a credited invoice names its credit note"))
    }

    private fun creditPart(
        caller: Caller,
        document: StoredRecord,
        plan: CreditPlan,
        command: NoteCommand,
    ): StoredRecord {
        val order = order(command, UUID.randomUUID())
        val note = parts.notes.credit(caller, document, plan, order)
        parts.settlement.credited(caller, document, CreditPlanner.entered(document.data, plan, order.id), order.reason)
        parts.extraWork.unbill(caller, document, plan.freedLines)
        InvoiceSearch.upsert(announce.events, caller.eventActorId, note)
        return note
    }

    /** The checked lines and sums of a debit note: written by hand only (400 `not_allowed`), above zero together. */
    private fun priced(
        caller: Caller,
        invoice: StoredRecord,
        noteId: UUID,
        asked: ObjectNode,
    ): ObjectNode {
        asked.path(InvoiceKind.LINES).forEachIndexed { index, line ->
            SOURCES
                .firstOrNull {
                    line.hasNonNull(
                        it,
                    )
                }?.let { throw ValidationFailedException("${InvoiceKind.LINES}[$index].$it", "not_allowed") }
        }
        val firm = parts.settings.of(caller.firmId)
        val target =
            LineTarget(
                noteId,
                caller.firmId,
                invoice.clientId ?: error("an invoice always has a client group"),
                invoice.data.path(InvoiceKind.PERIOD).asText(),
                parts.settlement.currencyOf(invoice),
                firm.vatRegistered,
                firm.noVatReason,
            )
        val priced = asked.deepCopy()
        parts.lines.build(target, priced)
        if (amountIn(priced, InvoiceKind.TOTAL).signum() <= 0) throw ValidationFailedException(InvoiceKind.LINES, "not_positive")
        return priced
    }

    private fun order(
        command: NoteCommand,
        id: UUID,
    ): NoteOrder {
        val reason = textIn(command.input, InvoiceKind.REASON) ?: throw ValidationFailedException(InvoiceKind.REASON, "required")
        return NoteOrder(id, reason, parts.inputs.of(command.input))
    }

    private fun find(
        caller: Caller,
        id: UUID,
    ): StoredRecord = store.reader.find(InvoiceKind.table, caller.firmId, id)?.let(store.rows::toModel) ?: throw NotFoundException()

    private companion object {
        const val CREATED = 201
        const val ID = "id"

        /** Statuses a note is made in: an issued document that is not credited in full. */
        val CREDITABLE = InvoiceKind.PAYABLE + InvoiceKind.PAID

        /** What a debit note's line may not name: it is an increase written by hand. */
        val SOURCES = listOf(InvoiceLines.ENGAGEMENT_ID, InvoiceLines.EXTRA_WORK_ID, InvoiceLines.JOB_ID)
    }
}
