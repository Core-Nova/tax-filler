package bg.taxfiller.filing.client

import bg.taxfiller.filing.model.FirmGrantSource
import bg.taxfiller.filing.model.GrantsUnavailableException
import com.fasterxml.jackson.databind.JsonNode
import org.springframework.http.HttpHeaders
import org.springframework.web.client.HttpClientErrorException
import org.springframework.web.client.RestClient
import org.springframework.web.client.RestClientException
import java.time.Clock
import java.time.Instant
import java.util.UUID

/**
 * [FirmGrantSource] over identity-service's `GET /v1/delegations` (PV10, AX04), called with the taxpayer's own token: a
 * grant she gave (`given`) that is `active`, held by the firm (`granteeKind firm`, `firmId`), covers the year and the
 * country and has not reached its end. A 4xx is "no grant"; a 5xx or no answer is [GrantsUnavailableException]. Nothing
 * of the answer is logged or kept.
 */
class IdentityFirmGrants(
    private val http: RestClient,
    private val clock: Clock,
) : FirmGrantSource {
    override fun hasLiveFirmGrant(
        firmId: UUID,
        taxYear: Int,
        country: String,
        bearerToken: String,
    ): Boolean {
        val answer =
            try {
                http
                    .get()
                    .uri("/v1/delegations")
                    .header(HttpHeaders.AUTHORIZATION, "Bearer $bearerToken")
                    .retrieve()
                    .body(JsonNode::class.java)
            } catch (_: HttpClientErrorException) {
                return false
            } catch (e: RestClientException) {
                throw GrantsUnavailableException(e)
            }
        val now = clock.instant()
        return answer?.get("given")?.any { live(it, firmId, taxYear, country, now) } ?: false
    }

    private fun live(
        grant: JsonNode,
        firmId: UUID,
        taxYear: Int,
        country: String,
        now: Instant,
    ): Boolean {
        val firm = grant["granteeKind"]?.asText() == FIRM && grant["firmId"]?.asText() == firmId.toString()
        val active = grant["status"]?.asText() == ACTIVE
        val year = grant["taxYears"]?.any { it.asInt() == taxYear } ?: false
        val countries = grant["countries"]?.map { it.asText().uppercase() }.orEmpty()
        val inCountry = countries.isEmpty() || country in countries
        val notEnded = grant["expiresAt"]?.asText()?.let { runCatching { Instant.parse(it) }.getOrNull() }?.isAfter(now) ?: false
        return firm && active && year && inCountry && notEnded
    }

    private companion object {
        const val FIRM = "firm"
        const val ACTIVE = "active"
    }
}
