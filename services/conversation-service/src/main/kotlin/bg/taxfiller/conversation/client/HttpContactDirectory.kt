package bg.taxfiller.conversation.client

import bg.taxfiller.contracts.practice.ContactMatchRequest
import bg.taxfiller.contracts.practice.MatchContactsByEmailApi
import bg.taxfiller.conversation.model.ContactDirectory
import bg.taxfiller.conversation.model.SenderMatch
import bg.taxfiller.security.service.ClientCredentialsTokens
import bg.taxfiller.security.service.ServiceTokenUnavailableException
import org.springframework.web.client.RestClientException
import java.util.UUID

/**
 * [ContactDirectory] over practice-service's `POST /v1/internal/contact-matches` (AF14; the generated
 * [MatchContactsByEmailApi], F02a) with this service's machine token (scope `contacts:match`, `aud` practice-service
 * only, P06). The address travels in the body, never in a URL. One active contact's client is a match; none, several
 * clients, a refusal, an outage or an answer not of the contract's shape is no match (the mail waits in triage
 * unfiled). Nothing of the address is logged.
 */
class HttpContactDirectory(
    private val practice: MatchContactsByEmailApi,
    private val tokens: ClientCredentialsTokens,
) : ContactDirectory {
    override fun match(
        firmId: UUID,
        address: String,
    ): SenderMatch? {
        val matches =
            try {
                practice.matchContactsByEmail(ContactMatchRequest(firmId, address), tokens.token()).matches
            } catch (_: RestClientException) {
                return null
            } catch (_: ServiceTokenUnavailableException) {
                return null
            }
        if (matches.map { it.clientId }.distinct().size != 1) return null
        val first = matches.first()
        return SenderMatch(clientId = first.clientId, contactId = first.contactId, entityId = first.entityId)
    }
}
