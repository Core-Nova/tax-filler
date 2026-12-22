package bg.taxfiller.practice.client

import bg.taxfiller.practice.model.SelfSignupDetails
import bg.taxfiller.practice.model.SelfSignupUnavailableException
import bg.taxfiller.practice.model.SelfSignups
import bg.taxfiller.security.service.ClientCredentialsTokens
import bg.taxfiller.security.service.ServiceTokenUnavailableException
import com.fasterxml.jackson.databind.JsonNode
import org.springframework.http.HttpStatus
import org.springframework.web.client.HttpClientErrorException
import org.springframework.web.client.RestClient
import org.springframework.web.client.RestClientException
import java.util.UUID

/**
 * [SelfSignups] over identity-service's `GET /v1/internal/self-signups/{signupId}` (AF56; service call
 * `practice-identity-self-signup`) with this service's machine token (scope `signups:read`). 404 and 410 `gone` are no
 * sign-up (null); anything else that is not an answer of the design's shape is [SelfSignupUnavailableException], so the
 * event is delivered again. `newsConsent` and `newsConsentVersion` are optional: an identity that does not send them
 * means no consent. Nothing of the answer is logged.
 *
 * The route is `getSelfSignup` in contracts/openapi/identity.yaml; this reads the JSON itself until a generated client
 * replaces the parsing (F02a).
 */
class HttpSelfSignups(
    private val http: RestClient,
    private val tokens: ClientCredentialsTokens?,
) : SelfSignups {
    // the client exceptions are deliberately not kept as causes: their messages can carry the address and the answer
    // body; the reason names the status only
    @Suppress("SwallowedException")
    override fun read(signupId: UUID): SelfSignupDetails? {
        val token = token()
        val body =
            try {
                http
                    .get()
                    .uri("/v1/internal/self-signups/{signupId}", signupId)
                    .header("Authorization", "Bearer $token")
                    .retrieve()
                    .body(JsonNode::class.java)
            } catch (e: HttpClientErrorException) {
                if (e.statusCode == HttpStatus.NOT_FOUND || e.statusCode == HttpStatus.GONE) return null
                if (e.statusCode == HttpStatus.UNAUTHORIZED) tokens?.discard(token)
                throw SelfSignupUnavailableException("status_${e.statusCode.value()}")
            } catch (_: RestClientException) {
                throw SelfSignupUnavailableException("unreachable")
            }
        return body?.let(::details) ?: throw SelfSignupUnavailableException("shape")
    }

    @Suppress("SwallowedException") // the reason is the token client's own short code; nothing else is kept
    private fun token(): String {
        val source = tokens ?: throw SelfSignupUnavailableException("no_client_secret")
        return try {
            source.token()
        } catch (e: ServiceTokenUnavailableException) {
            throw SelfSignupUnavailableException(e.reason)
        }
    }

    private fun details(body: JsonNode): SelfSignupDetails? {
        val signupId = uuid(body, "signupId")
        val userId = uuid(body, "userId")
        val firmId = uuid(body, "firmId")
        val email =
            body
                .path("email")
                .takeIf { it.isTextual }
                ?.asText()
                ?.takeIf { it.isNotBlank() }
        val ids = listOfNotNull(signupId, userId, firmId)
        if (ids.size < ID_COUNT || email == null) return null
        val consent = body.path("newsConsent").takeIf { it.isBoolean }?.asBoolean()
        val version = body.path("newsConsentVersion").takeIf { it.isTextual }?.asText()
        val name = body.path("displayName").takeIf { it.isTextual }?.asText()
        return SelfSignupDetails(ids[0], ids[1], ids[2], email, name, consent, version)
    }

    private fun uuid(
        body: JsonNode,
        field: String,
    ): UUID? = body.path(field).takeIf { it.isTextual }?.let { runCatching { UUID.fromString(it.asText()) }.getOrNull() }

    private companion object {
        const val ID_COUNT = 3
    }
}
