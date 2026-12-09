package bg.taxfiller.conversation.client

import bg.taxfiller.conversation.model.ClientNames
import com.fasterxml.jackson.databind.JsonNode
import org.springframework.http.HttpHeaders
import org.springframework.web.client.RestClient
import org.springframework.web.client.RestClientException
import java.util.UUID

/**
 * [ClientNames] from practice-service's own read routes (`GET /v1/clients/{id}`, `GET /v1/entities/{id}`) with the
 * caller's token forwarded, so practice decides who may read them (another firm's or a restricted client's is 404
 * there). A name practice does not give (refused, not found, down) is left out: its placeholder stays for the author,
 * and the mail cannot be sent until it is filled. The names are used for the response's text only, never kept apart.
 */
class HttpClientNames(
    private val practiceUrl: String,
) : ClientNames {
    private val http = RestClient.create()

    override fun names(
        clientId: UUID,
        entityId: UUID?,
        bearerToken: String?,
    ): Map<String, String> {
        val names = mutableMapOf<String, String>()
        nameOf("clients", clientId, bearerToken)?.let { names[CLIENT] = it }
        entityId?.let { id -> nameOf("entities", id, bearerToken)?.let { names[ENTITY] = it } }
        return names
    }

    private fun nameOf(
        records: String,
        id: UUID,
        bearerToken: String?,
    ): String? =
        try {
            http
                .get()
                .uri("${practiceUrl.trimEnd('/')}/v1/$records/{id}", id)
                .headers { headers -> bearerToken?.let { headers.set(HttpHeaders.AUTHORIZATION, "Bearer $it") } }
                .retrieve()
                .body(JsonNode::class.java)
                ?.path("data")
                ?.path("name")
                ?.asText("")
                ?.takeIf { it.isNotBlank() }
        } catch (_: RestClientException) {
            null
        }

    companion object {
        const val CLIENT = "client"
        const val ENTITY = "entity"
    }
}
