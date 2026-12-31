package bg.taxfiller.billing.service

import bg.taxfiller.billing.model.InvoiceKind
import bg.taxfiller.billing.model.InvoicePolicy
import bg.taxfiller.billing.model.TaxEventDateRequiredException
import bg.taxfiller.billing.model.ValidationFailedException
import com.fasterxml.jackson.databind.JsonNode
import java.time.LocalDate
import java.time.YearMonth

/**
 * The date of the tax event of a document issued today (ЗДДС чл. 25, чл. 113, ал. 4, чл. 114, ал. 1, т. 10; V50). The
 * right day depends on the contract, so it is asked for and never guessed once the billed period is over.
 */
class TaxEventDates(
    private val policy: InvoicePolicy,
) {
    /**
     * Of an invoice: the [stated] one, else the draft's, else today while the billed period still runs (after it 422
     * `tax_event_date_required`). Not in the future and not far before the billed period (400).
     */
    fun ofInvoice(
        data: JsonNode,
        stated: LocalDate?,
        today: LocalDate,
    ): LocalDate {
        val period = YearMonth.parse(data.path(InvoiceKind.PERIOD).asText())
        val date = stated ?: dateIn(data, InvoiceKind.TAX_EVENT_DATE)
        if (date == null) {
            if (period.atEndOfMonth().isBefore(today)) throw TaxEventDateRequiredException()
            return today
        }
        return checked(date, period.atDay(1).minusMonths(policy.taxEventMonthsBefore), today)
    }

    /** Of a note: the day the change was agreed, today unless [stated]; never before the tax event of the [document] it changes. */
    fun ofNote(
        document: JsonNode,
        stated: LocalDate?,
        today: LocalDate,
    ): LocalDate {
        val earliest = dateIn(document, InvoiceKind.TAX_EVENT_DATE) ?: dateIn(document, InvoiceKind.ISSUE_DATE)
        return if (stated == null) today else checked(stated, earliest ?: stated, today)
    }

    /** Whether a document of the tax event on [date] is issued [today] after the time the law gives. */
    fun late(
        date: LocalDate,
        today: LocalDate,
    ): Boolean = today.isAfter(date.plusDays(policy.issueWithinDays))

    private fun checked(
        date: LocalDate,
        earliest: LocalDate,
        today: LocalDate,
    ): LocalDate {
        if (date.isAfter(today)) throw ValidationFailedException(InvoiceKind.TAX_EVENT_DATE, "in_future")
        if (date.isBefore(earliest)) throw ValidationFailedException(InvoiceKind.TAX_EVENT_DATE, "too_early")
        return date
    }
}
