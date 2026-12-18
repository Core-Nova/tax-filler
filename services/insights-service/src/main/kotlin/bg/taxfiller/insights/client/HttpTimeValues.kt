package bg.taxfiller.insights.client

import bg.taxfiller.common.Currency
import bg.taxfiller.contracts.work.GetTimeValuesApi
import bg.taxfiller.contracts.work.GetTimeValuesQuery
import bg.taxfiller.contracts.work.TimeValuesItemsItem
import bg.taxfiller.insights.model.TimeValueLine
import bg.taxfiller.insights.model.TimeValues
import bg.taxfiller.insights.model.TimeValuesUnavailableException
import org.springframework.http.HttpStatusCode
import org.springframework.web.client.HttpClientErrorException
import org.springframework.web.client.RestClientException
import java.math.BigDecimal
import java.time.LocalDate

/**
 * [TimeValues] over work-service's `GET /v1/time-values` (`report.read`; the generated [GetTimeValuesApi], F02), with the
 * caller's token forwarded so work-service decides which client groups and whether costs the caller sees. 404 is the firm
 * having `firm.time_tracking` off (null); any other refusal, error, timeout or answer that is not understood is a
 * [TimeValuesUnavailableException]. The timeouts are those of the RestClient the config wraps.
 */
class HttpTimeValues(
    private val work: GetTimeValuesApi,
) : TimeValues {
    override fun values(
        from: LocalDate,
        to: LocalDate,
        bearerToken: String?,
    ): List<TimeValueLine>? {
        if (bearerToken == null) throw TimeValuesUnavailableException()
        val answer =
            try {
                work.getTimeValues(GetTimeValuesQuery(from, to), bearerToken)
            } catch (e: HttpClientErrorException) {
                if (e.statusCode == HttpStatusCode.valueOf(NOT_FOUND)) return null
                throw TimeValuesUnavailableException(e)
            } catch (e: RestClientException) {
                throw TimeValuesUnavailableException(e)
            }
        return try {
            answer.items.map(::lineOf)
        } catch (e: IllegalArgumentException) {
            throw TimeValuesUnavailableException(e)
        }
    }

    private fun lineOf(item: TimeValuesItemsItem) =
        TimeValueLine(
            item.clientId,
            Currency.valueOf(item.currency),
            item.billableMinutes,
            item.billedMinutes,
            item.unratedMinutes,
            BigDecimal(item.billableValue),
            BigDecimal(item.billedValue),
            BigDecimal(item.wipValue),
            item.cost?.let { BigDecimal(it) },
            item.costedMinutes,
        )

    private companion object {
        const val NOT_FOUND = 404
    }
}
