package bg.taxfiller.insights.client

import bg.taxfiller.common.Currency
import bg.taxfiller.insights.model.TimeValueLine
import bg.taxfiller.insights.model.TimeValues
import bg.taxfiller.insights.model.TimeValuesUnavailableException
import com.fasterxml.jackson.databind.JsonNode
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpStatusCode
import org.springframework.http.client.SimpleClientHttpRequestFactory
import org.springframework.web.client.HttpClientErrorException
import org.springframework.web.client.RestClient
import org.springframework.web.client.RestClientException
import java.math.BigDecimal
import java.time.Duration
import java.time.LocalDate
import java.util.UUID

/**
 * [TimeValues] over work-service's `GET /v1/time-values` (`report.read`), with the caller's token forwarded so work-service
 * decides which client groups and whether costs the caller sees. 404 is the firm having `firm.time_tracking` off (null);
 * any other refusal, error, timeout or answer that is not understood is a [TimeValuesUnavailableException].
 */
class HttpTimeValues(
    private val workUrl: String,
    timeout: Duration,
) : TimeValues {
    private val http: RestClient =
        RestClient
            .builder()
            .requestFactory(
                SimpleClientHttpRequestFactory().apply {
                    setConnectTimeout(timeout.toMillis().toInt())
                    setReadTimeout(timeout.toMillis().toInt())
                },
            ).build()

    override fun values(
        from: LocalDate,
        to: LocalDate,
        bearerToken: String?,
    ): List<TimeValueLine>? {
        if (bearerToken == null) throw TimeValuesUnavailableException()
        val body =
            try {
                http
                    .get()
                    .uri("${workUrl.trimEnd('/')}/v1/time-values?from={from}&to={to}", from, to)
                    .header(HttpHeaders.AUTHORIZATION, "Bearer $bearerToken")
                    .retrieve()
                    .body(JsonNode::class.java)
            } catch (e: HttpClientErrorException) {
                if (e.statusCode == HttpStatusCode.valueOf(NOT_FOUND)) return null
                throw TimeValuesUnavailableException(e)
            } catch (e: RestClientException) {
                throw TimeValuesUnavailableException(e)
            }
        if (body == null || !body.path("items").isArray) throw TimeValuesUnavailableException()
        return try {
            body.path("items").map(::lineOf)
        } catch (e: IllegalArgumentException) {
            throw TimeValuesUnavailableException(e)
        }
    }

    private fun lineOf(item: JsonNode) =
        TimeValueLine(
            item.path("clientId").takeIf { it.isTextual }?.let { UUID.fromString(it.asText()) },
            Currency.valueOf(item.path("currency").asText()),
            item.path("billableMinutes").asLong(),
            item.path("billedMinutes").asLong(),
            item.path("unratedMinutes").asLong(),
            BigDecimal(item.path("billableValue").asText()),
            BigDecimal(item.path("billedValue").asText()),
            BigDecimal(item.path("wipValue").asText()),
            item.path("cost").takeIf { it.isTextual }?.let { BigDecimal(it.asText()) },
            item.path("costedMinutes").takeIf { it.isNumber }?.asLong(),
        )

    private companion object {
        const val NOT_FOUND = 404
    }
}
