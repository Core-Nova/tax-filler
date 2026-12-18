package bg.taxfiller.conversation.client

import bg.taxfiller.conversation.model.ContactDirectory
import bg.taxfiller.conversation.model.SenderMatch
import bg.taxfiller.security.service.ClientCredentialsTokens
import bg.taxfiller.security.service.ServiceTokenUnavailableException
import com.fasterxml.jackson.databind.JsonNode
import org.springframework.http.HttpHeaders
import org.springframework.http.MediaType
import org.springframework.web.client.RestClient
import org.springframework.web.client.RestClientException
import java.util.UUID

/**
 * [ContactDirectory] over practice-service's `POST /v1/internal/contact-matches` (AF14) with this service's machine
 * token (scope `contacts:match`, `aud` practice-service only, P06). The address travels in the body, never in a URL.
 * One active contact's client is a match; none, several clients, a refusal or an outage is no match (the mail waits
 * in triage unfiled). Nothing of the address is logged.
 */
class HttpContactDirectory(
    private val practiceUrl: String,
    private val tokens: ClientCredentialsTokens,
) : ContactDirectory {
    private val http = RestClient.create()

    override fun match(
        firmId: UUID,
        address: String,
    ): SenderMatch? {
        val answer =
            try {
                http
                    .post()
                    .uri("${practiceUrl.trimEnd('/')}/v1/internal/contact-matches")
                    .header(HttpHeaders.AUTHORIZATION, "Bearer ${tokens.token()}")
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(mapOf("firmId" to firmId.toString(), "email" to address))
                    .retrieve()
                    .body(JsonNode::class.java)
            } catch (_: RestClientException) {
                null
            } catch (_: ServiceTokenUnavailableException) {
                null
            } ?: return null
        val matches = answer.path("matches").toList()
        val clients = matches.map { it.path("clientId").asText() }.distinct()
        if (clients.size != 1) return null
        val first = matches.first()
        return runCatching {
            SenderMatch(
                clientId = UUID.fromString(first.path("clientId").asText()),
                contactId = UUID.fromString(first.path("contactId").asText()),
                entityId = first.path("entityId").takeIf { it.isTextual }?.let { UUID.fromString(it.asText()) },
            )
        }.getOrNull()
    }
}
