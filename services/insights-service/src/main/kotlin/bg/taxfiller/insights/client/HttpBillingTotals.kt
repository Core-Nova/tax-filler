package bg.taxfiller.insights.client

import bg.taxfiller.common.Currency
import bg.taxfiller.common.Money
import bg.taxfiller.contracts.billing.InvoiceTotal
import bg.taxfiller.contracts.billing.ListInvoiceTotalsApi
import bg.taxfiller.contracts.billing.ListInvoiceTotalsQuery
import bg.taxfiller.insights.model.BillingTotals
import bg.taxfiller.insights.model.BillingUnavailableException
import bg.taxfiller.insights.model.InvoiceAmount
import org.springframework.web.client.RestClientException
import java.math.BigDecimal
import java.util.UUID

/**
 * [BillingTotals] over billing-service's `GET /v1/invoice-totals` (total and paid so far; `invoice.read`; the generated [ListInvoiceTotalsApi],
 * F02), with the caller's token forwarded so billing decides with its own rules. At most [BATCH] ids a call; the
 * connect and read timeouts are those of the RestClient the config wraps. Any refusal, error, timeout or answer that is not
 * understood is a [BillingUnavailableException]: a report with a half-read amount would be wrong, so it is marked partial
 * instead.
 */
class HttpBillingTotals(
    private val billing: ListInvoiceTotalsApi,
) : BillingTotals {
    override fun totals(
        invoiceIds: Collection<UUID>,
        bearerToken: String?,
    ): Map<UUID, InvoiceAmount> {
        if (bearerToken == null) throw BillingUnavailableException()
        return invoiceIds
            .distinct()
            .chunked(BATCH)
            .flatMap { batch -> items(batch, bearerToken) }
            .toMap()
    }

    private fun items(
        batch: List<UUID>,
        bearerToken: String,
    ): List<Pair<UUID, InvoiceAmount>> {
        val answer =
            try {
                billing.listInvoiceTotals(ListInvoiceTotalsQuery(batch), bearerToken)
            } catch (e: RestClientException) {
                throw BillingUnavailableException(e)
            }
        return try {
            answer.items.map { it.invoiceId to moneyOf(it) }
        } catch (e: IllegalArgumentException) {
            throw BillingUnavailableException(e)
        }
    }

    /** The total and what was paid on it; an answer without `paid` (an older billing-service) means nothing paid, one in another currency is not understood. */
    private fun moneyOf(item: InvoiceTotal): InvoiceAmount {
        val total = Money(BigDecimal(item.total.amount), Currency.valueOf(item.total.currency))
        val paid = item.paid?.let { Money(BigDecimal(it.amount), Currency.valueOf(it.currency)) } ?: Money.zero(total.currency)
        require(paid.currency == total.currency) { "paid is in another currency than the total" }
        return InvoiceAmount(total, paid)
    }

    private companion object {
        const val BATCH = 200
    }
}
