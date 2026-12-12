package bg.taxfiller.practice.client

import bg.taxfiller.practice.model.IdentityUnavailableException
import bg.taxfiller.practice.model.PortalInvitations
import com.fasterxml.jackson.databind.JsonNode
import org.springframework.http.HttpHeaders
import org.springframework.http.MediaType
import org.springframework.http.client.SimpleClientHttpRequestFactory
import org.springframework.web.client.RestClient
import org.springframework.web.client.RestClientException
import java.time.Duration
import java.util.UUID

/**
 * [PortalInvitations] over identity-service's `POST /v1/contact-invites`, with the caller's token forwarded, so identity
 * decides for itself whether this member may invite. Any failure is 503 `identity_unavailable`: the access stays as it was.
 */
class HttpPortalInvitations(
    identityUrl: String,
) : PortalInvitations {
    private val endpoint = "${identityUrl.trimEnd('/')}/v1/contact-invites"
    private val http =
        RestClient
            .builder()
            .requestFactory(
                SimpleClientHttpRequestFactory().apply {
                    setConnectTimeout(CONNECT_TIMEOUT)
                    setReadTimeout(READ_TIMEOUT)
                },
            ).build()

    override fun invite(
        portalAccessId: UUID,
        email: String,
        bearerToken: String?,
    ): UUID {
        val answer =
            try {
                http
                    .post()
                    .uri(endpoint)
                    .contentType(MediaType.APPLICATION_JSON)
                    .headers { headers -> bearerToken?.let { headers.set(HttpHeaders.AUTHORIZATION, "Bearer $it") } }
                    .body(mapOf("portalAccessId" to portalAccessId, "email" to email))
                    .retrieve()
                    .body(JsonNode::class.java)
            } catch (_: RestClientException) {
                throw IdentityUnavailableException()
            }
        val id = answer?.path("id")?.asText().orEmpty()
        return runCatching { UUID.fromString(id) }.getOrNull() ?: throw IdentityUnavailableException()
    }

    private companion object {
        val CONNECT_TIMEOUT: Duration = Duration.ofSeconds(2)
        val READ_TIMEOUT: Duration = Duration.ofSeconds(5)
    }
}
