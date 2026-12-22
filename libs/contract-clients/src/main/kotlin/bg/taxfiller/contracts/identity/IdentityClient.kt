// GENERATED from contracts/openapi/identity.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.identity

import org.springframework.http.HttpHeaders
import org.springframework.http.MediaType
import org.springframework.web.client.RestClient
import org.springframework.web.client.RestClientException
import java.util.UUID

/**
 * `POST /v1/contact-invites` of identity-service (`createContactInvite`).
 * Call map: practice-portal-invitations.
 */
interface CreateContactInviteApi {
    fun createContactInvite(
        request: ContactInviteCreate,
        bearer: String,
    ): ContactInvite
}

/**
 * `GET /v1/internal/accounts/{id}/contact-points` of identity-service (`getAccountContactPoints`).
 * Call map: notification-contact-points.
 */
interface GetAccountContactPointsApi {
    fun getAccountContactPoints(
        id: String,
        bearer: String,
    ): ContactPoints
}

/**
 * `GET /v1/workspaces/{id}` of identity-service (`getMyWorkspace`).
 * Call map: billing-workspace-membership.
 */
interface GetMyWorkspaceApi {
    fun getMyWorkspace(
        id: String,
        bearer: String,
    ): Workspace
}

/**
 * `GET /v1/internal/self-signups/{signupId}` of identity-service (`getSelfSignup`).
 * Call map: practice-identity-self-signup.
 */
interface GetSelfSignupApi {
    fun getSelfSignup(
        signupId: UUID,
        bearer: String,
    ): SelfSignup
}

/**
 * `GET /v1/delegations` of identity-service (`listMyDelegations`).
 * Call map: filing-firm-grants.
 */
interface ListMyDelegationsApi {
    fun listMyDelegations(bearer: String): MyDelegations
}

/**
 * identity-service's operations that other services call (contracts/service-calls.yaml), over [http] (the
 * RestClient with identity-service's base URL). Errors are Spring's RestClientException, as from any RestClient call.
 */
class IdentityRestClient(
    private val http: RestClient,
) : CreateContactInviteApi,
    GetAccountContactPointsApi,
    GetMyWorkspaceApi,
    GetSelfSignupApi,
    ListMyDelegationsApi {
    override fun createContactInvite(
        request: ContactInviteCreate,
        bearer: String,
    ): ContactInvite =
        http
            .post()
            .uri("/v1/contact-invites")
            .header(HttpHeaders.AUTHORIZATION, "Bearer $bearer")
            .contentType(MediaType.APPLICATION_JSON)
            .body(request)
            .retrieve()
            .body(ContactInvite::class.java)
            ?: throw RestClientException("identity-service createContactInvite: empty answer")

    override fun getAccountContactPoints(
        id: String,
        bearer: String,
    ): ContactPoints =
        http
            .get()
            .uri("/v1/internal/accounts/{id}/contact-points", id)
            .header(HttpHeaders.AUTHORIZATION, "Bearer $bearer")
            .retrieve()
            .body(ContactPoints::class.java)
            ?: throw RestClientException("identity-service getAccountContactPoints: empty answer")

    override fun getMyWorkspace(
        id: String,
        bearer: String,
    ): Workspace =
        http
            .get()
            .uri("/v1/workspaces/{id}", id)
            .header(HttpHeaders.AUTHORIZATION, "Bearer $bearer")
            .retrieve()
            .body(Workspace::class.java)
            ?: throw RestClientException("identity-service getMyWorkspace: empty answer")

    override fun getSelfSignup(
        signupId: UUID,
        bearer: String,
    ): SelfSignup =
        http
            .get()
            .uri("/v1/internal/self-signups/{signupId}", signupId)
            .header(HttpHeaders.AUTHORIZATION, "Bearer $bearer")
            .retrieve()
            .body(SelfSignup::class.java)
            ?: throw RestClientException("identity-service getSelfSignup: empty answer")

    override fun listMyDelegations(bearer: String): MyDelegations =
        http
            .get()
            .uri("/v1/delegations")
            .header(HttpHeaders.AUTHORIZATION, "Bearer $bearer")
            .retrieve()
            .body(MyDelegations::class.java)
            ?: throw RestClientException("identity-service listMyDelegations: empty answer")
}
