package bg.taxfiller.filing.client

import bg.taxfiller.filing.model.CorrectionWindow
import bg.taxfiller.filing.model.CorrectionWindowSource
import com.fasterxml.jackson.databind.JsonNode
import org.slf4j.LoggerFactory
import org.springframework.http.HttpHeaders
import org.springframework.web.client.RestClient
import org.springframework.web.client.RestClientException
import java.time.LocalDate
import java.time.format.DateTimeParseException

/**
 * [CorrectionWindowSource] over tax-engine's `GET /v1/{country}/{year}/deadlines` (`corrections`, PV20), called with the caller's
 * token. Rule pack data only: nothing of the user is sent. Any failure is "no window" (the client then shows the
 * conservative notice), logged with the exception class only.
 */
class TaxEngineCorrectionWindows(
    private val http: RestClient,
    private val returnRule: String,
    /** The jurisdiction's country in the engine path (CY05, `taxfiller.filing.country`). */
    private val country: String,
) : CorrectionWindowSource {
    private val log = LoggerFactory.getLogger(TaxEngineCorrectionWindows::class.java)

    override fun windowOf(
        taxYear: Int,
        bearerToken: String,
    ): CorrectionWindow? {
        val body =
            try {
                http
                    .get()
                    .uri("/v1/{country}/{year}/deadlines", country, taxYear)
                    .header(HttpHeaders.AUTHORIZATION, "Bearer $bearerToken")
                    .retrieve()
                    .body(JsonNode::class.java)
            } catch (e: RestClientException) {
                log.warn("correction window of {} unavailable: {}", taxYear, e.javaClass.simpleName)
                return null
            }
        val row =
            body?.path("corrections")?.firstOrNull {
                it.path("returnRule").asText("") == returnRule && it.path("period").asText("") == taxYear.toString()
            } ?: return null
        return try {
            CorrectionWindow(
                filingDeadline = LocalDate.parse(row.path("filingDeadline").asText("")),
                correctionLimit = LocalDate.parse(row.path("correctionLimit").asText("")),
                legalRef = row.path("legalRef").asText(""),
                verify = row.path("verify").asBoolean(true),
            )
        } catch (_: DateTimeParseException) {
            log.warn("correction window of {} unreadable", taxYear)
            null
        }
    }
}
