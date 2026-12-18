package bg.taxfiller.insights.service

import bg.taxfiller.common.Currency
import bg.taxfiller.common.Money
import bg.taxfiller.insights.model.AgingLine
import bg.taxfiller.insights.model.BearerTokenSource
import bg.taxfiller.insights.model.BillingTotals
import bg.taxfiller.insights.model.BillingUnavailableException
import bg.taxfiller.insights.model.FactCodes
import bg.taxfiller.insights.model.OpenInvoice
import bg.taxfiller.insights.model.ProfitabilityLine
import bg.taxfiller.insights.model.Report
import bg.taxfiller.insights.model.ReportName
import bg.taxfiller.insights.model.ReportQuery
import bg.taxfiller.insights.model.RevenueGroupLine
import bg.taxfiller.insights.model.RevenueInvoice
import bg.taxfiller.insights.model.RevenueLine
import bg.taxfiller.insights.repository.ReportRepository
import java.math.BigDecimal
import java.math.RoundingMode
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
            ReportName.REVENUE_BY_CLIENT -> revenueByClient(query)
            ReportName.PROFITABILITY -> profitability(query)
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

    /** AF36: the period's revenue per client group, per currency (what was issued, credited ones left out, and what was paid). */
    private fun revenueByClient(query: ReportQuery): Report {
        val invoices = transactions.inFirm(query.firmId) { reports.revenueInvoices(query) }
        val amounts = totalsOf(invoices.map { it.invoiceId })
        if (amounts == null) return report(ReportName.REVENUE_BY_CLIENT, query, emptyList(), emptyMap(), partial = true)
        val rows = clientRevenue(invoices, amounts, query)
        return report(ReportName.REVENUE_BY_CLIENT, query, rows, moneyTotals(rows.map { it.issued }))
    }

    private fun clientRevenue(
        invoices: List<RevenueInvoice>,
        amounts: Map<UUID, Money>,
        query: ReportQuery,
    ): List<RevenueGroupLine> {
        val period = query.from..query.to
        return invoices
            .mapNotNull { invoice -> invoice.clientId?.let { client -> Triple(client, invoice, amounts[invoice.invoiceId]) } }
            .mapNotNull { (client, invoice, amount) -> amount?.let { Triple(client, invoice, it) } }
            .groupBy { (client, _, amount) -> client to amount.currency }
            .map { (key, own) ->
                val issued = own.filter { (_, i, _) -> i.issuedOn.within(period) && i.status != FactCodes.INVOICE_CREDITED }
                val paid = own.filter { (_, i, _) -> i.paidOn.within(period) }
                RevenueGroupLine(
                    key.first,
                    issued.size,
                    sumOf(key.second, issued.map { it.third }),
                    paid.size,
                    sumOf(key.second, paid.map { it.third }),
                )
            }.filter { it.invoicesIssued > 0 || it.invoicesPaid > 0 }
            .sortedWith(compareBy({ it.clientId.toString() }, { it.issued.currency }))
    }

    /**
     * AF36: work in progress and profitability per client group: the period's billable hours, the part already billed (jobs
     * invoiced), the unbilled rest (WIP), the revenue issued in the period per currency and the effective rate, the revenue
     * over the billable hours (two places). A client with several currencies has a row each, with the same hours; the
     * totals count each client's hours once. No cost rate is stored, so there is no margin: the rate is revenue per hour.
     * When billing does not answer the rows keep the hours and the report is `partial: [amounts]`.
     */
    private fun profitability(query: ReportQuery): Report {
        val invoices = transactions.inFirm(query.firmId) { reports.revenueInvoices(query) }
        val hours = transactions.inFirm(query.firmId) { reports.hoursBilled(query) }
        val amounts = totalsOf(invoices.map { it.invoiceId })
        val revenue = amounts?.let { clientRevenue(invoices, it, query) }.orEmpty().groupBy { it.clientId }
        val rows =
            (hours.map { it.clientId } + revenue.keys).distinct().sortedBy { it.toString() }.flatMap { client ->
                val own = hours.firstOrNull { it.clientId == client }
                val billable = own?.billableHours ?: BigDecimal.ZERO
                val billed = own?.billedHours ?: BigDecimal.ZERO
                val lines = revenue[client].orEmpty()
                if (lines.isEmpty()) {
                    listOf(ProfitabilityLine(client, billable, billed, billable - billed, null, null))
                } else {
                    lines.map { ProfitabilityLine(client, billable, billed, billable - billed, it.issued, rateOf(it.issued, billable)) }
                }
            }
        val once = rows.distinctBy { it.clientId }
        val totals =
            mapOf(
                "billableHours" to sumHours(once.map { it.billableHours }),
                "billedHours" to sumHours(once.map { it.billedHours }),
                "unbilledHours" to sumHours(once.map { it.unbilledHours }),
            ) + moneyTotals(rows.mapNotNull { it.issued })
        return report(ReportName.PROFITABILITY, query, rows, totals, partial = amounts == null)
    }

    private fun rateOf(
        revenue: Money,
        hours: BigDecimal,
    ): Money? = if (hours.signum() == 0) null else Money(revenue.amount.divide(hours, 2, RoundingMode.HALF_UP), revenue.currency)

    private fun sumHours(values: List<BigDecimal>): String =
        values.fold(BigDecimal.ZERO, BigDecimal::add).setScale(2, RoundingMode.HALF_UP).toPlainString()

    private fun sumOf(
        currency: Currency,
        amounts: List<Money>,
    ): Money = amounts.fold(Money.zero(currency), Money::plus).rounded()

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
