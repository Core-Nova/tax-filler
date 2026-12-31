package bg.taxfiller.billing.service

import bg.taxfiller.billing.model.BillingSettings
import bg.taxfiller.billing.model.Caller
import bg.taxfiller.billing.model.FirmSettings
import bg.taxfiller.billing.model.InvoiceKind
import bg.taxfiller.billing.repository.InvoiceNumberSeries
import bg.taxfiller.common.CurrencyCalendar
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.node.ObjectNode
import java.time.Clock
import java.time.LocalDate
import java.time.ZoneId

/** What a document must hold when it is issued: the parties and VAT grounds, the tax event date and the currency. */
data class DocumentRules(
    val parties: InvoiceParties,
    val dates: TaxEventDates,
    val conversion: InvoiceConversion,
    val currencies: CurrencyCalendar,
)

/**
 * Makes a document an issued one, once: both parties' details are copied onto it, its figures are put in the currency of
 * the issue date (V50), and it is dated and numbered. Numbers come from the firm's one series for invoices, credit notes
 * and debit notes (10 digits, sequential, no gaps `[verify]` against ЗДДС чл. 114 and its rules), taken last and in the
 * transaction of the issue. Dates are Europe/Sofia days.
 */
class InvoiceIssuing(
    private val numbers: InvoiceNumberSeries,
    private val settings: FirmSettings,
    private val rules: DocumentRules,
    private val clock: Clock,
) {
    /** [data] of a draft invoice as issued by [caller], with what the request states ([input]). */
    fun invoice(
        caller: Caller,
        data: ObjectNode,
        input: IssueInput,
    ): ObjectNode {
        val firm = settings.of(caller.firmId)
        val today = today()
        val issuer = rules.parties.issuer(firm)
        val recipient = rules.parties.recipient(data, input.recipient)
        val taxEvent = rules.dates.ofInvoice(data, input.taxEventDate, today)
        val checked = rules.parties.vatChecked(data, firm)
        checked.replace(InvoiceKind.ISSUER, issuer)
        checked.replace(InvoiceKind.RECIPIENT, recipient)
        return finished(caller, checked, taxEvent, firm)
    }

    /**
     * [data] of a credit or debit note to [document] as issued by [caller]. The client is the one on [document] unless
     * [input] states them (documents issued before V50 carry none). A debit note's lines are checked like an invoice's;
     * a credit note takes back the VAT that was charged, whatever the firm's registration is now.
     */
    fun note(
        caller: Caller,
        data: ObjectNode,
        document: JsonNode,
        input: IssueInput,
    ): ObjectNode {
        val firm = settings.of(caller.firmId)
        val issuer = rules.parties.issuer(firm)
        val recipient = rules.parties.recipient(document, input.recipient)
        val taxEvent = rules.dates.ofNote(document, input.taxEventDate, today())
        val checked = if (isCredit(data)) rules.parties.withReasons(data, firm) else rules.parties.vatChecked(data, firm)
        checked.replace(InvoiceKind.ISSUER, issuer)
        checked.replace(InvoiceKind.RECIPIENT, recipient)
        return finished(caller, checked, taxEvent, firm)
    }

    private fun finished(
        caller: Caller,
        data: ObjectNode,
        taxEvent: LocalDate,
        firm: BillingSettings,
    ): ObjectNode {
        val today = today()
        val currency = rules.currencies.currencyOf(today.year) ?: error("no currency configured for ${today.year}")
        return rules.conversion.into(data, currency).apply {
            put(InvoiceKind.ISSUE_DATE, today.toString())
            put(InvoiceKind.TAX_EVENT_DATE, taxEvent.toString())
            if (!isCredit(this) && !has(InvoiceKind.DUE_DATE)) {
                put(InvoiceKind.DUE_DATE, today.plusDays(firm.paymentTermDays.toLong()).toString())
            }
            put(InvoiceKind.ISSUED_BY, caller.sub)
            if (rules.dates.late(taxEvent, today)) putArray(InvoiceKind.WARNINGS).add(InvoiceKind.ISSUED_LATE)
            put(InvoiceKind.NUMBER, String.format(NUMBER_FORMAT, numbers.next(caller.firmId)))
        }
    }

    private fun isCredit(data: JsonNode): Boolean = data.path(InvoiceKind.KIND).asText() == InvoiceKind.KIND_CREDIT_NOTE

    private fun today(): LocalDate = LocalDate.now(clock.withZone(SOFIA))

    private companion object {
        val SOFIA: ZoneId = ZoneId.of("Europe/Sofia")
        const val NUMBER_FORMAT = "%010d"
    }
}
