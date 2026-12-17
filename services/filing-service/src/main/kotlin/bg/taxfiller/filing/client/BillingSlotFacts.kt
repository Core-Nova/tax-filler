package bg.taxfiller.filing.client

import bg.taxfiller.filing.model.SlotFactsSource
import bg.taxfiller.filing.model.SlotsUnavailableException
import bg.taxfiller.security.authz.SlotFacts
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.node.NullNode
import org.springframework.http.HttpHeaders
import org.springframework.web.client.RestClient
import org.springframework.web.client.RestClientException
import java.util.UUID

/**
 * [SlotFactsSource] over billing-service's cached counter `GET /v1/workspaces/{id}/slots/{season}/facts?taxpayerId=`
 * (AC08), called with the caller's token (the custodian's). 200 gives `used`, `limit` and `held`; any 4xx is "no facts"
 * (null); a 5xx or no answer is [SlotsUnavailableException]. Ids and the year only leave filing.
 */
class BillingSlotFacts(
    private val http: RestClient,
) : SlotFactsSource {
    override fun facts(
        workspaceId: UUID,
        season: Int,
        taxpayerId: UUID,
        bearerToken: String,
    ): SlotFacts? {
        val answer =
            try {
                http
                    .get()
                    .uri("/v1/workspaces/{id}/slots/{season}/facts?taxpayerId={taxpayer}", workspaceId, season, taxpayerId)
                    .header(HttpHeaders.AUTHORIZATION, "Bearer $bearerToken")
                    .exchange { _, response ->
                        val status = response.statusCode.value()
                        if (status >= SERVER_ERROR) throw SlotsUnavailableException()
                        val body = if (status == OK) response.bodyTo(JsonNode::class.java) else null
                        body ?: NullNode.instance
                    }
            } catch (e: RestClientException) {
                throw SlotsUnavailableException(e)
            }
        return answer.takeUnless { it.isNull }?.let(::factsOf)
    }

    private fun factsOf(body: JsonNode): SlotFacts? {
        val used = body.path("used")
        val limit = body.path("limit")
        if (!used.canConvertToInt() || !limit.canConvertToInt()) return null
        return SlotFacts(used.asInt(), limit.asInt(), body.path("held").asBoolean(false))
    }

    private companion object {
        const val OK = 200
        const val SERVER_ERROR = 500
    }
}
