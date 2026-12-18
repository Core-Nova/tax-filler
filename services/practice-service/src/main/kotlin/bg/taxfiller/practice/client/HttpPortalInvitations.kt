package bg.taxfiller.practice.client

import bg.taxfiller.contracts.identity.ContactInviteCreate
import bg.taxfiller.contracts.identity.CreateContactInviteApi
import bg.taxfiller.practice.model.IdentityUnavailableException
import bg.taxfiller.practice.model.PortalInvitations
import org.springframework.web.client.RestClientException
import java.util.UUID

/**
 * [PortalInvitations] over identity-service's `POST /v1/contact-invites` (the generated [CreateContactInviteApi], F02a),
 * with the caller's token forwarded, so identity decides for itself whether this member may invite. Any failure, an
 * answer not of the contract's shape included, is 503 `identity_unavailable`: the access stays as it was.
 */
class HttpPortalInvitations(
    private val identity: CreateContactInviteApi,
) : PortalInvitations {
    override fun invite(
        portalAccessId: UUID,
        email: String,
        bearerToken: String?,
    ): UUID {
        val token = bearerToken ?: throw IdentityUnavailableException()
        return try {
            identity.createContactInvite(ContactInviteCreate(portalAccessId, email), token).id
        } catch (_: RestClientException) {
            throw IdentityUnavailableException()
        }
    }
}
