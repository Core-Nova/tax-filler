package bg.taxfiller.identity.config

import jakarta.servlet.http.HttpServletRequest
import org.springframework.http.HttpHeaders
import org.springframework.security.authentication.AuthenticationProvider
import org.springframework.security.core.Authentication
import org.springframework.security.oauth2.core.AuthorizationGrantType
import org.springframework.security.oauth2.core.ClientAuthenticationMethod
import org.springframework.security.oauth2.core.OAuth2AuthenticationException
import org.springframework.security.oauth2.core.OAuth2ErrorCodes
import org.springframework.security.oauth2.core.endpoint.OAuth2ParameterNames
import org.springframework.security.oauth2.server.authorization.authentication.OAuth2ClientAuthenticationToken
import org.springframework.security.oauth2.server.authorization.client.RegisteredClient
import org.springframework.security.oauth2.server.authorization.client.RegisteredClientRepository
import org.springframework.security.web.authentication.AuthenticationConverter

/**
 * A public client (the phone app, G10) naming itself on a refresh or a revocation. Spring Authorization Server
 * authenticates a public client only on the code redemption (by its PKCE verifier), so without this the app could neither
 * renew its access token nor revoke its refresh token at sign-out. The refresh token itself is the proof on a refresh
 * (it is bound to the client and rotates with reuse detection, D10); a revocation only ever ends the client's own tokens.
 */
class PublicClientRequest(
    clientId: String,
    parameters: Map<String, Any>,
) : OAuth2ClientAuthenticationToken(clientId, ClientAuthenticationMethod.NONE, null, parameters)

/** Reads [PublicClientRequest]: `client_id` only (no secret, no Authorization header), on a refresh or at [revocationPath]. */
class PublicClientRequestConverter(
    private val revocationPath: String,
) : AuthenticationConverter {
    override fun convert(request: HttpServletRequest): Authentication? {
        if (request.getHeader(HttpHeaders.AUTHORIZATION) != null) return null
        if (request.getParameter(OAuth2ParameterNames.CLIENT_SECRET) != null) return null
        val refresh = request.getParameter(OAuth2ParameterNames.GRANT_TYPE) == AuthorizationGrantType.REFRESH_TOKEN.value
        val revoke = request.requestURI.removePrefix(request.contextPath) == revocationPath
        if (!refresh && !revoke) return null
        val ids = request.getParameterValues(OAuth2ParameterNames.CLIENT_ID) ?: return null
        if (ids.size != 1 || ids[0].isBlank()) throw invalidClient()
        val parameters =
            request.parameterMap
                .filterKeys { it != OAuth2ParameterNames.CLIENT_ID }
                .mapValues { (_, values) -> if (values.size == 1) values[0] else values }
        return PublicClientRequest(ids[0], parameters)
    }
}

/** Authenticates a [PublicClientRequest] for a client registered with `none` only and, on a refresh, the refresh grant. */
class PublicClientRequestProvider(
    private val clients: RegisteredClientRepository,
) : AuthenticationProvider {
    override fun supports(authentication: Class<*>): Boolean = PublicClientRequest::class.java.isAssignableFrom(authentication)

    override fun authenticate(authentication: Authentication): Authentication {
        val request = authentication as PublicClientRequest
        val client = clients.findByClientId(request.principal as String) ?: throw invalidClient()
        if (!isPublic(client)) throw invalidClient()
        val refresh = request.additionalParameters[OAuth2ParameterNames.GRANT_TYPE] == AuthorizationGrantType.REFRESH_TOKEN.value
        if (refresh && AuthorizationGrantType.REFRESH_TOKEN !in client.authorizationGrantTypes) throw invalidClient()
        return OAuth2ClientAuthenticationToken(client, ClientAuthenticationMethod.NONE, null)
    }

    companion object {
        /** A client that has no secret at all: registered with the `none` method and nothing else. */
        fun isPublic(client: RegisteredClient): Boolean = client.clientAuthenticationMethods == setOf(ClientAuthenticationMethod.NONE)
    }
}

private fun invalidClient() = OAuth2AuthenticationException(OAuth2ErrorCodes.INVALID_CLIENT)
