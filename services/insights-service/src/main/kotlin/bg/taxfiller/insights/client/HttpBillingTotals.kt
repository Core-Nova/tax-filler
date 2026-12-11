package bg.taxfiller.insights.client

import bg.taxfiller.common.Currency
import bg.taxfiller.common.Money
import bg.taxfiller.insights.model.BillingTotals
import bg.taxfiller.insights.model.BillingUnavailableException
import com.fasterxml.jackson.databind.JsonNode
import org.springframework.http.HttpHeaders
import org.springframework.http.client.SimpleClientHttpRequestFactory
import org.springframework.web.client.RestClient
import org.springframework.web.client.RestClientException
import java.math.BigDecimal
import java.time.Duration
import java.util.UUID

/**
 * [BillingTotals] over billing-service's `GET /v1/invoice-totals` (`invoice.read`), with the caller's token forwarded
 * so billing decides with its own rules. At most [BATCH] ids a call; every call has a connect and a read timeout of
 * [timeout]. Any refusal, error, timeout or answer that is not understood is a [BillingUnavailableException]: a report
 * with a half-read amount would be wrong, so it is marked partial instead.
 */
class HttpBillingTotals(
    private val billingUrl: String,
    timeout: Duration,
) : BillingTotals {
    private val http: RestClient =
        RestClient
            .builder()
            .requestFactory(
                SimpleClientHttpRequestFactory().apply {
                    setConnectTimeout(timeout.toMillis().toInt())
                    setReadTimeout(timeout.toMillis().toInt())
                },
            ).build()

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
        val body =
            try {
                http
                    .get()
                    .uri("${billingUrl.trimEnd('/')}/v1/invoice-totals?ids={ids}", batch.joinToString(","))
                    .header(HttpHeaders.AUTHORIZATION, "Bearer $bearerToken")
                    .retrieve()
                    .body(JsonNode::class.java)
            } catch (e: RestClientException) {
                throw BillingUnavailableException(e)
            }
        if (body == null || !body.path("items").isArray) throw BillingUnavailableException()
        return try {
            body
                .path(
                    "items",
                ).elements()
                .asSequence()
                .map { UUID.fromString(it.path("invoiceId").asText()) to moneyOf(it.path("total")) }
                .toList()
        } catch (e: IllegalArgumentException) {
            throw BillingUnavailableException(e)
        }
    }

    private fun moneyOf(total: JsonNode): Money =
        Money(BigDecimal(total.path("amount").asText()), Currency.valueOf(total.path("currency").asText()))

    private companion object {
        const val BATCH = 200
    }
}
