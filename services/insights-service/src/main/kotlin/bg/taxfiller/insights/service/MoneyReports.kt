package bg.taxfiller.insights.service

import bg.taxfiller.common.Currency
import bg.taxfiller.common.Money
import bg.taxfiller.insights.model.AgingLine
import bg.taxfiller.insights.model.BearerTokenSource
import bg.taxfiller.insights.model.BillingTotals
import bg.taxfiller.insights.model.BillingUnavailableException
import bg.taxfiller.insights.model.FactCodes
import bg.taxfiller.insights.model.OpenInvoice
import bg.taxfiller.insights.model.Report
import bg.taxfiller.insights.model.ReportName
import bg.taxfiller.insights.model.ReportQuery
import bg.taxfiller.insights.model.RevenueInvoice
import bg.taxfiller.insights.model.RevenueLine
import bg.taxfiller.insights.repository.ReportRepository
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/**
 * The reports with amounts (aging, revenue). Firm events carry no amounts (owner decision, 2026-12-11), so the invoice
 * facts (ids, states, days) are read in a firm transaction, the transaction ends, and only then the totals are read from
 * billing-service with the caller's token, with a timeout. Money stays decimal per currency and is never mixed. When
 * billing does not answer, the report still answers: its rows are empty, its counts stay and `partial` is `[amounts]`.
 * An invoice billing does not return (hidden from the caller there, a draft) is left out of the amounts.
 */
class MoneyReports(
    private val reports: ReportRepository,
    private val transactions: FirmTransactions,
    private val billing: BillingTotals,
    private val tokens: BearerTokenSource,
) {
    fun build(
        name: ReportName,
        query: ReportQuery,
    ): Report =
        when (name) {
            ReportName.AGING -> aging(query)
            ReportName.REVENUE -> revenue(query)
            else -> throw IllegalArgumentException("${name.key} has no amounts")
        }

    private fun aging(query: ReportQuery): Report {
        val open = transactions.inFirm(query.firmId) { reports.openInvoices(query) }
        val amounts = totalsOf(open.map { it.invoiceId })
        if (amounts == null) return report(ReportName.AGING, query, emptyList(), mapOf("invoices" to open.size.toString()), partial = true)
        val rows =
            open
                .mapNotNull { invoice -> amounts[invoice.invoiceId]?.let { invoice to it } }
                .groupBy { (invoice, amount) -> Triple(invoice.clientId, bucketOf(invoice), amount.currency) }
                .map { (key, invoices) ->
                    AgingLine(key.first, key.second, invoices.size, invoices.map { it.second }.reduce(Money::plus).rounded())
                }.sortedWith(compareBy({ it.clientId }, { BUCKETS.indexOf(it.bucket) }, { it.amount.currency }))
        val totals = mapOf("invoices" to rows.sumOf { it.invoices }.toString()) + moneyTotals(rows.map { it.amount })
        return report(ReportName.AGING, query, rows, totals)
    }

    private fun revenue(query: ReportQuery): Report {
        val invoices = transactions.inFirm(query.firmId) { reports.revenueInvoices(query) }
        val amounts = totalsOf(invoices.map { it.invoiceId })
        if (amounts == null) return report(ReportName.REVENUE, query, emptyList(), emptyMap(), partial = true)
        val rows =
            invoices
                .mapNotNull { invoice -> amounts[invoice.invoiceId]?.let { invoice to it } }
                .groupBy({ it.second.currency }, { it })
                .map { (currency, own) -> revenueLine(currency, own, query) }
                .filter { it.invoicesIssued > 0 || it.invoicesPaid > 0 }
                .sortedBy { it.issued.currency }
        return report(ReportName.REVENUE, query, rows, moneyTotals(rows.map { it.issued }))
    }

    private fun revenueLine(
        currency: Currency,
        own: List<Pair<RevenueInvoice, Money>>,
        query: ReportQuery,
    ): RevenueLine {
        val period = query.from..query.to
        val issued = own.filter { (i, _) -> i.issuedOn.within(period) && i.status != FactCodes.INVOICE_CREDITED }
        val paid = own.filter { (i, _) -> i.paidOn.within(period) }
        val unpaid = issued.filter { (i, _) -> i.status in OPEN }
        return RevenueLine(
            issued.size,
            sum(currency, issued),
            paid.size,
            sum(currency, paid),
            sum(currency, unpaid),
        )
    }

    private fun LocalDate?.within(period: ClosedRange<LocalDate>): Boolean = this != null && this in period

    private fun sum(
        currency: Currency,
        rows: List<Pair<RevenueInvoice, Money>>,
    ): Money = rows.map { it.second }.fold(Money.zero(currency), Money::plus).rounded()

    /** The totals of [ids] from billing-service, or null when it does not answer (the report is then partial). */
    private fun totalsOf(ids: List<UUID>): Map<UUID, Money>? =
        try {
            if (ids.isEmpty()) emptyMap() else billing.totals(ids.distinct(), tokens.current())
        } catch (_: BillingUnavailableException) {
            null
        }

    private fun report(
        name: ReportName,
        query: ReportQuery,
        rows: List<Any>,
        totals: Map<String, String>,
        partial: Boolean = false,
    ) = Report(name, Instant.EPOCH, query.from, query.to, rows, totals, if (partial) listOf(AMOUNTS) else emptyList())

    private fun moneyTotals(amounts: List<Money>): Map<String, String> =
        amounts
            .groupBy { it.currency }
            .mapKeys { "amount.${it.key.name}" }
            .mapValues { (_, list) ->
                list
                    .reduce(Money::plus)
                    .rounded()
                    .amount
                    .toPlainString()
            }

    private fun bucketOf(invoice: OpenInvoice): String =
        when {
            invoice.daysOverdue <= 0 -> BUCKETS[0]
            invoice.daysOverdue <= DAYS_30 -> BUCKETS[1]
            invoice.daysOverdue <= DAYS_60 -> BUCKETS[2]
            invoice.daysOverdue <= DAYS_90 -> BUCKETS[3]
            else -> BUCKETS[4]
        }

    companion object {
        /** The `partial` section name of a report whose amounts billing-service could not give. */
        const val AMOUNTS = "amounts"
        private const val DAYS_30 = 30
        private const val DAYS_60 = 60
        private const val DAYS_90 = 90
        private val BUCKETS = listOf("current", "d1_30", "d31_60", "d61_90", "d90_plus")
        private val OPEN = setOf(FactCodes.INVOICE_ISSUED, FactCodes.INVOICE_OVERDUE)
    }
}
