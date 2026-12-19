package bg.taxfiller.insights.service

import bg.taxfiller.common.Currency
import bg.taxfiller.common.Money
import bg.taxfiller.insights.model.AgingLine
import bg.taxfiller.insights.model.BearerTokenSource
import bg.taxfiller.insights.model.BillingTotals
import bg.taxfiller.insights.model.BillingUnavailableException
import bg.taxfiller.insights.model.FactCodes
import bg.taxfiller.insights.model.FeeValues
import bg.taxfiller.insights.model.InvoiceAmount
import bg.taxfiller.insights.model.OpenInvoice
import bg.taxfiller.insights.model.ProfitabilityLine
import bg.taxfiller.insights.model.Report
import bg.taxfiller.insights.model.ReportName
import bg.taxfiller.insights.model.ReportQuery
import bg.taxfiller.insights.model.RevenueGroupLine
import bg.taxfiller.insights.model.RevenueInvoice
import bg.taxfiller.insights.model.RevenueLine
import bg.taxfiller.insights.model.TimeValueLine
import bg.taxfiller.insights.model.TimeValues
import bg.taxfiller.insights.model.TimeValuesUnavailableException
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
 * An invoice billing does not return (hidden from the caller there, a draft) is left out of the amounts. Billing also
 * answers what was paid so far: the reports that show unpaid money (aging, `revenue.unpaid`) count an invoice with its
 * total less paid, the ones that show issued or paid revenue keep the full total. Nothing of this is stored here.
 */
class MoneyReports(
    private val reports: ReportRepository,
    private val transactions: FirmTransactions,
    private val billing: BillingTotals,
    private val tokens: BearerTokenSource,
    private val timeValues: TimeValues = TimeValues { _, _, _ -> null },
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
                .groupBy { (invoice, amount) -> Triple(invoice.clientId, bucketOf(invoice), amount.total.currency) }
                .map { (key, invoices) ->
                    AgingLine(key.first, key.second, invoices.size, invoices.map { it.second.outstanding() }.reduce(Money::plus).rounded())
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
                .groupBy({ it.second.total.currency }, { it })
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
        amounts: Map<UUID, InvoiceAmount>,
        query: ReportQuery,
    ): List<RevenueGroupLine> {
        val period = query.from..query.to
        return invoices
            .mapNotNull { invoice -> invoice.clientId?.let { client -> Triple(client, invoice, amounts[invoice.invoiceId]) } }
            .mapNotNull { (client, invoice, amount) -> amount?.let { Triple(client, invoice, it) } }
            .groupBy { (client, _, amount) -> client to amount.total.currency }
            .map { (key, own) ->
                val issued = own.filter { (_, i, _) -> i.issuedOn.within(period) && i.status != FactCodes.INVOICE_CREDITED }
                val paid = own.filter { (_, i, _) -> i.paidOn.within(period) }
                RevenueGroupLine(
                    key.first,
                    issued.size,
                    sumOf(key.second, issued.map { it.third.total }),
                    paid.size,
                    sumOf(key.second, paid.map { it.third.total }),
                )
            }.filter { it.invoicesIssued > 0 || it.invoicesPaid > 0 }
            .sortedWith(compareBy({ it.clientId.toString() }, { it.issued.currency }))
    }

    /**
     * AF36: work in progress and profitability per client group: the period's billable hours, the part already billed (jobs
     * invoiced), the unbilled rest (WIP), the revenue issued in the period per currency and the effective rate, the revenue
     * over the billable hours (two places). A client with several currencies has a row each, with the same hours; the
     * totals count each client's hours once. When billing does not answer the rows keep the hours and the report is
     * `partial: [amounts]`.
     *
     * AF24 (the firm has `firm.time_tracking` on): each row also holds the fees of its currency, work-service's value of
     * the logged time at the rates of the day: [FeeValues] (billable value, billed value, work in progress in fees,
     * unrated hours and, for `firm.manage`, cost and margins). A currency that has time but no revenue gets a row of its own.
     * When work-service does not answer the rows have no fees and the report is `partial: [values]`.
     */
    private fun profitability(query: ReportQuery): Report {
        val invoices = transactions.inFirm(query.firmId) { reports.revenueInvoices(query) }
        val hours = transactions.inFirm(query.firmId) { reports.hoursBilled(query) }
        val amounts = totalsOf(invoices.map { it.invoiceId })
        val revenue = amounts?.let { clientRevenue(invoices, it, query) }.orEmpty().groupBy { it.clientId }
        val values = timeValuesOf(query)
        val fees = values.lines.filter { it.clientId != null }.groupBy { it.clientId!! }
        val rows =
            (hours.map { it.clientId } + revenue.keys + fees.keys).distinct().sortedBy { it.toString() }.flatMap { client ->
                val own = hours.firstOrNull { it.clientId == client }
                val billable = own?.billableHours ?: BigDecimal.ZERO
                val billed = own?.billedHours ?: BigDecimal.ZERO
                val issued = revenue[client].orEmpty().associateBy { it.issued.currency }
                val valued = fees[client].orEmpty().associateBy { it.currency }
                val currencies = (issued.keys + valued.keys).sortedBy { it.name }
                if (currencies.isEmpty()) {
                    listOf(ProfitabilityLine(client, billable, billed, billable - billed, null, null))
                } else {
                    currencies.map { currency ->
                        val revenueMoney = issued[currency]?.issued
                        ProfitabilityLine(
                            client,
                            billable,
                            billed,
                            billable - billed,
                            revenueMoney,
                            revenueMoney?.let { rateOf(it, billable) },
                            valued[currency]?.let { feesOf(it, revenueMoney) },
                        )
                    }
                }
            }
        val once = rows.distinctBy { it.clientId }
        val totals =
            mapOf(
                "billableHours" to sumHours(once.map { it.billableHours }),
                "billedHours" to sumHours(once.map { it.billedHours }),
                "unbilledHours" to sumHours(once.map { it.unbilledHours }),
            ) + moneyTotals(rows.mapNotNull { it.issued }) + feeTotals(rows.mapNotNull { it.fees })
        val partial = listOfNotNull(AMOUNTS.takeIf { amounts == null }, VALUES.takeIf { values.failed })
        return Report(ReportName.PROFITABILITY, Instant.EPOCH, query.from, query.to, rows, totals, partial)
    }

    /** What work-service says time is worth in the period: no lines while time tracking is off for the firm, [failed] when it did not answer. */
    private fun timeValuesOf(query: ReportQuery): TimeValuesRead =
        try {
            TimeValuesRead(timeValues.values(query.from, query.to, tokens.current()).orEmpty(), false)
        } catch (_: TimeValuesUnavailableException) {
            TimeValuesRead(emptyList(), true)
        }

    private class TimeValuesRead(
        val lines: List<TimeValueLine>,
        val failed: Boolean,
    )

    private fun feesOf(
        line: TimeValueLine,
        issued: Money?,
    ): FeeValues {
        val currency = line.currency
        val cost = line.cost?.let { Money(it, currency).rounded() }
        return FeeValues(
            Money(line.billableValue, currency).rounded(),
            Money(line.billedValue, currency).rounded(),
            Money(line.wipValue, currency).rounded(),
            BigDecimal.valueOf(line.unratedMinutes).divide(MINUTES_PER_HOUR, 2, RoundingMode.HALF_UP),
            cost,
            cost?.let { Money(line.billableValue, currency).rounded().minus(it) },
            if (cost != null && issued != null) issued.minus(cost) else null,
        )
    }

    private fun feeTotals(fees: List<FeeValues>): Map<String, String> =
        feeTotal("fees.billable", fees.map { it.billableValue }) +
            feeTotal("fees.wip", fees.map { it.wipFees }) +
            feeTotal("fees.cost", fees.mapNotNull { it.cost }) +
            feeTotal("fees.margin", fees.mapNotNull { it.margin })

    private fun feeTotal(
        prefix: String,
        amounts: List<Money>,
    ): Map<String, String> =
        amounts
            .groupBy { it.currency }
            .mapKeys { "$prefix.${it.key.name}" }
            .mapValues { (_, list) ->
                list
                    .reduce(Money::plus)
                    .rounded()
                    .amount
                    .toPlainString()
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
        own: List<Pair<RevenueInvoice, InvoiceAmount>>,
        query: ReportQuery,
    ): RevenueLine {
        val period = query.from..query.to
        val issued = own.filter { (i, _) -> i.issuedOn.within(period) && i.status != FactCodes.INVOICE_CREDITED }
        val paid = own.filter { (i, _) -> i.paidOn.within(period) }
        val unpaid = issued.filter { (i, _) -> i.status in OPEN }
        return RevenueLine(
            issued.size,
            sum(currency, issued) { it.total },
            paid.size,
            sum(currency, paid) { it.total },
            sum(currency, unpaid) { it.outstanding() },
        )
    }

    private fun LocalDate?.within(period: ClosedRange<LocalDate>): Boolean = this != null && this in period

    /** The sum of [pick] over [rows]: the full total for issued and paid revenue, what is still open for unpaid money. */
    private fun sum(
        currency: Currency,
        rows: List<Pair<RevenueInvoice, InvoiceAmount>>,
        pick: (InvoiceAmount) -> Money,
    ): Money = rows.map { pick(it.second) }.fold(Money.zero(currency), Money::plus).rounded()

    /** The totals of [ids] from billing-service, or null when it does not answer (the report is then partial). */
    private fun totalsOf(ids: List<UUID>): Map<UUID, InvoiceAmount>? =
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

        /** The `partial` section name of a report whose fee values work-service could not give (AF24). */
        const val VALUES = "values"
        private val MINUTES_PER_HOUR: BigDecimal = BigDecimal.valueOf(60)
        private const val DAYS_30 = 30
        private const val DAYS_60 = 60
        private const val DAYS_90 = 90
        private val BUCKETS = listOf("current", "d1_30", "d31_60", "d61_90", "d90_plus")
        private val OPEN = setOf(FactCodes.INVOICE_ISSUED, FactCodes.INVOICE_PARTLY_PAID, FactCodes.INVOICE_OVERDUE)
    }
}
