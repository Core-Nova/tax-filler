package bg.taxfiller.insights.client

import bg.taxfiller.common.Currency
import bg.taxfiller.common.Money
import bg.taxfiller.contracts.billing.InvoiceTotal
import bg.taxfiller.contracts.billing.ListInvoiceTotalsApi
import bg.taxfiller.contracts.billing.ListInvoiceTotalsQuery
import bg.taxfiller.insights.model.BillingTotals
import bg.taxfiller.insights.model.BillingUnavailableException
import org.springframework.web.client.RestClientException
import java.math.BigDecimal
import java.util.UUID

/**
 * [BillingTotals] over billing-service's `GET /v1/invoice-totals` (`invoice.read`; the generated [ListInvoiceTotalsApi],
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
    ): Map<UUID, Money> {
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
    ): List<Pair<UUID, Money>> {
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

    private fun moneyOf(item: InvoiceTotal): Money = Money(BigDecimal(item.total.amount), Currency.valueOf(item.total.currency))

    private companion object {
        const val BATCH = 200
    }
}
