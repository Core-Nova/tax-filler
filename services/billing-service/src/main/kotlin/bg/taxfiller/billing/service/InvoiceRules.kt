package bg.taxfiller.billing.service

import bg.taxfiller.billing.event.BillingEventRecorder
import bg.taxfiller.billing.event.InvoiceFacts
import bg.taxfiller.billing.model.BillingPermissions
import bg.taxfiller.billing.model.CreditAsk
import bg.taxfiller.billing.model.FirmSettings
import bg.taxfiller.billing.model.InvoiceKind
import bg.taxfiller.billing.model.NoLinesException
import bg.taxfiller.billing.model.RecordChange
import bg.taxfiller.billing.model.StoredRecord
import bg.taxfiller.billing.model.TransitionContext
import bg.taxfiller.billing.model.ValidationFailedException
import bg.taxfiller.common.CurrencyCalendar
import bg.taxfiller.messaging.BillingEvents
import bg.taxfiller.records.Transition
import bg.taxfiller.records.TransitionNotAllowedException
import com.fasterxml.jackson.databind.node.ObjectNode
import java.math.BigDecimal
import java.time.Clock
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID

/** What the invoice rules work with: the lines, the client check, issuing (numbers, dates, credit notes), extra work and events. */
data class InvoiceParts(
    val lines: InvoiceLines,
    val clients: ClientReferences,
    val issuing: InvoiceIssuing,
    val extraWork: ExtraWorkBilling,
    val events: BillingEventRecorder,
    val issueNotice: InvoiceIssuedNotice,
    val notes: InvoiceNotes,
    val inputs: IssueInputs,
    val settings: FirmSettings,
)

/**
 * Invoices: a new one names a client group the caller may invoice (the decision function decides it; a hidden one is
 * 400 `not_found`), which never changes. A draft is in the currency of the day it was opened and keeps it until it is
 * issued in the one of the issue date (V50, [InvoiceIssuing]); the billed period never decides it. Every change checks
 * the period and builds the lines and their totals ([InvoiceLines]). Issuing needs a line (422 `no_lines`), both parties'
 * details and the date of the tax event, numbers and dates it, bills its extra work, publishes `billing.firm_invoice.issued.v1` with the filed jobs it bills and (`billing.invoice_notice`) notifies the
 * client's contacts with `pay` ([InvoiceIssuedNotice]). Crediting needs a reason, issues the
 * credit note of all that is not credited yet ([InvoiceNotes]; a note in part is [InvoiceNoteService]'s), frees the extra work and publishes `billing.firm_invoice.credited.v1`. A credit note never moves; only a
 * draft is deleted.
 */
class InvoiceRules(
    private val parts: InvoiceParts,
    /** The currency of each year's documents (CY06), configured from the country's packs. */
    private val currencies: CurrencyCalendar,
    private val clock: Clock,
) : RecordRules {
    override val type = InvoiceKind.type

    override fun prepare(draft: Draft): ObjectNode {
        val data = draft.data.deepCopy()
        val before = draft.before
        val sent = uuidIn(data, InvoiceKind.CLIENT_ID)
        val clientId = sent ?: before?.clientId ?: throw ValidationFailedException(InvoiceKind.CLIENT_ID, "required")
        if (before == null) {
            parts.clients.requireClient(draft.caller, clientId, BillingPermissions.INVOICE_ISSUE)
            data.put(InvoiceKind.KIND, InvoiceKind.KIND_INVOICE)
        } else {
            parts.clients.requireSameClient(before, sent)
        }
        val period = data.path(InvoiceKind.PERIOD).asText("").ifEmpty { throw ValidationFailedException(InvoiceKind.PERIOD, "required") }
        period.take(YEAR_DIGITS).toIntOrNull()?.let(currencies::currencyOf)
            ?: throw ValidationFailedException(InvoiceKind.PERIOD, "invalid")
        val currency = before?.let { textOf(it, InvoiceKind.CURRENCY) } ?: currencyToday()
        data.put(InvoiceKind.CURRENCY, currency)
        val firm = parts.settings.of(draft.caller.firmId)
        val target = LineTarget(draft.id, draft.caller.firmId, clientId, period, currency, firm.vatRegistered, firm.noVatReason)
        parts.lines.build(target, data)
        return data
    }

    private fun currencyToday(): String {
        val year = LocalDate.now(clock.withZone(SOFIA)).year
        return currencies.currencyOf(year) ?: error("no currency configured for $year")
    }

    private fun textOf(
        record: StoredRecord,
        field: String,
    ): String? =
        record.data
            .path(field)
            .takeIf { it.isTextual }
            ?.asText()

    override fun moving(
        context: TransitionContext,
        move: Transition<TransitionContext>,
    ): ObjectNode =
        when (move.key) {
            InvoiceKind.ISSUE -> issue(context)
            InvoiceKind.CREDIT -> credit(context)
            else -> context.record.data
        }

    private fun issue(context: TransitionContext): ObjectNode {
        if (context.record.data
                .path(InvoiceKind.LINES)
                .isEmpty
        ) {
            throw NoLinesException()
        }
        val issued = parts.issuing.invoice(context.caller, context.record.data, parts.inputs.of(context.input))
        issued.putMoney(InvoiceKind.PAID_AMOUNT, BigDecimal.ZERO)
        return issued
    }

    private fun credit(context: TransitionContext): ObjectNode {
        val record = context.record
        if (InvoiceKind.isCreditNote(record)) throw TransitionNotAllowedException(record.status, InvoiceKind.CREDITED)
        val reason = reasonOf(context) ?: throw ValidationFailedException(INPUT_REASON, "required")
        val noteId = UUID.randomUUID()
        return CreditPlanner.entered(record.data, CreditPlanner.plan(record.data, CreditAsk.Rest), noteId).apply {
            put(InvoiceKind.CREDITED_BY, noteId.toString())
            put(InvoiceKind.CREDIT_REASON, reason)
        }
    }

    override fun moveNote(context: TransitionContext): String? = if (context.record.status == InvoiceKind.DRAFT) null else reasonOf(context)

    override fun saved(change: RecordChange) {
        val before = change.before ?: return announceRemoved(change)
        val after = change.after ?: return announceRemoved(change)
        if (before.status == InvoiceKind.DRAFT && after.status == InvoiceKind.ISSUED) {
            parts.extraWork.bill(change.caller, after)
            parts.events.invoice(BillingEvents.FIRM_INVOICE_ISSUED, change.caller.eventActorId, issuedFacts(after))
            parts.issueNotice.send(change.caller, after)
        }
        if (before.status != InvoiceKind.CREDITED && after.status == InvoiceKind.CREDITED) {
            val order =
                NoteOrder(
                    uuidIn(after.data, InvoiceKind.CREDITED_BY) ?: error("a credited invoice names its credit note"),
                    textOf(after, InvoiceKind.CREDIT_REASON) ?: error("a credited invoice has the reason"),
                    parts.inputs.of(change.input),
                )
            val note = parts.notes.credit(change.caller, before, CreditPlanner.plan(before.data, CreditAsk.Rest), order)
            parts.extraWork.unbill(change.caller, after)
            parts.events.invoice(BillingEvents.FIRM_INVOICE_CREDITED, change.caller.eventActorId, facts(after).copy(creditNoteId = note.id))
            InvoiceSearch.upsert(parts.events, change.caller.eventActorId, note)
        }
        if (before.status != after.status) InvoiceSearch.upsert(parts.events, change.caller.eventActorId, after)
    }

    /** A deleted invoice is forgotten by the search; only a draft is deleted and a draft has no number, so this is a no-op then. */
    private fun announceRemoved(change: RecordChange) {
        change.before?.let { InvoiceSearch.remove(parts.events, change.caller.eventActorId, it) }
    }

    override fun deleteBlocker(record: StoredRecord): String? = if (record.status == InvoiceKind.DRAFT) null else NOT_DRAFT

    override fun offers(
        record: StoredRecord,
        key: String,
    ): Boolean = key != InvoiceKind.CREDIT || !InvoiceKind.isCreditNote(record)

    private fun facts(record: StoredRecord) =
        InvoiceFacts(record.firmId, record.id, record.clientId ?: error("an invoice always has a client group"))

    /** The issued event's facts: the billed jobs, and (AX12, insights-service's aging report) the due date; never an amount. */
    private fun issuedFacts(record: StoredRecord): InvoiceFacts =
        facts(record).copy(
            jobIds = jobIds(record),
            dueDate = dateIn(record.data, InvoiceKind.DUE_DATE),
        )

    /** The filed jobs the lines bill, once each. */
    private fun jobIds(record: StoredRecord): List<UUID> =
        record.data
            .path(InvoiceKind.LINES)
            .mapNotNull { uuidIn(it, InvoiceLines.JOB_ID) }
            .distinct()

    /** The credit's reason (`input.reason`): 400 when it is longer than a history note may be. */
    private fun reasonOf(context: TransitionContext): String? {
        val reason = textIn(context.input, InvoiceKind.REASON) ?: return null
        if (reason.length > MAX_REASON) throw ValidationFailedException(INPUT_REASON, "too_long")
        return reason
    }

    private companion object {
        val SOFIA: ZoneId = ZoneId.of("Europe/Sofia")
        const val YEAR_DIGITS = 4
        const val MAX_REASON = 500
        const val NOT_DRAFT = "not_draft"
        const val INPUT_REASON = "input.reason"
    }
}
