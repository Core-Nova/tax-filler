package bg.taxfiller.billing.client

import bg.taxfiller.billing.model.EngagementFee
import bg.taxfiller.billing.model.EngagementFees
import bg.taxfiller.billing.model.PracticeUnavailableException
import com.fasterxml.jackson.databind.JsonNode
import org.springframework.http.HttpHeaders
import org.springframework.web.client.HttpClientErrorException
import org.springframework.web.client.RestClient
import org.springframework.web.client.RestClientException
import java.util.UUID

/**
 * [EngagementFees] over practice-service's own read route (`GET /v1/engagements/{id}`), with the caller's token
 * forwarded, so practice decides with its own rules (404 for another firm or a restricted client). 401, 403 and 404
 * mean not readable; any other failure is 503 `practice_unavailable`. Only the fee and the service key are kept.
 */
class HttpEngagementFees(
    private val practiceUrl: String,
) : EngagementFees {
    private val http = RestClient.create()

    override fun feeOf(
        engagementId: UUID,
        bearerToken: String?,
    ): EngagementFee? {
        val body =
            try {
                http
                    .get()
                    .uri("${practiceUrl.trimEnd('/')}/v1/engagements/{id}", engagementId)
                    .headers { headers -> bearerToken?.let { headers.set(HttpHeaders.AUTHORIZATION, "Bearer $it") } }
                    .retrieve()
                    .body(JsonNode::class.java)
            } catch (e: HttpClientErrorException) {
                if (e.statusCode.value() in REFUSED) return null
                throw PracticeUnavailableException()
            } catch (_: RestClientException) {
                throw PracticeUnavailableException()
            }
        return feeIn(body?.path("data"))
    }

    private fun feeIn(data: JsonNode?): EngagementFee? {
        val fee = data?.path("fee") ?: return null
        val amount = fee.path("amount").asText("").toBigDecimalOrNull() ?: return null
        val currency = fee.path("currency").asText("").ifEmpty { return null }
        val serviceKey = data.path("serviceKey").takeIf { it.isTextual }?.asText()
        return EngagementFee(serviceKey, amount, currency)
    }

    private companion object {
        val REFUSED = setOf(401, 403, 404)
    }
}
