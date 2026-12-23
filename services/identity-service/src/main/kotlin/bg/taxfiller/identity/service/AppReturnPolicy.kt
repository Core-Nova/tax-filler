package bg.taxfiller.identity.service

import bg.taxfiller.identity.config.IdentityProperties
import bg.taxfiller.identity.model.AppReturn
import bg.taxfiller.identity.model.AppReturnCheck
import org.springframework.security.oauth2.server.authorization.client.RegisteredClientRepository
import org.springframework.stereotype.Service
import org.springframework.web.util.UriComponentsBuilder

/**
 * Decides whether a Google step may end in the phone app instead of the web app's security page: only at a redirect URI
 * registered for the phone app's public client, and only an app scheme (never http or https, so it cannot become an open
 * redirect to a web origin), with a state of the agreed shape.
 */
interface AppReturnPolicy {
    /** Nothing asked ([uri] and [state] both empty) is [AppReturnCheck.None]; anything else is valid or refused. */
    fun check(
        uri: String?,
        state: String?,
    ): AppReturnCheck

    /** [url] (an identity page address) with the target's two query values added; unchanged for null. */
    fun withTarget(
        url: String,
        target: AppReturn?,
    ): String

    /** The way back into the app: [target]'s URI with `<param>=<value>` and the state. */
    fun location(
        target: AppReturn,
        param: String,
        value: String,
    ): String
}

@Service
class RegisteredAppReturnPolicy(
    private val clients: RegisteredClientRepository,
    private val props: IdentityProperties,
) : AppReturnPolicy {
    override fun check(
        uri: String?,
        state: String?,
    ): AppReturnCheck {
        if (uri.isNullOrEmpty() && state.isNullOrEmpty()) return AppReturnCheck.None
        if (uri.isNullOrEmpty() || state.isNullOrEmpty() || !AppReturn.STATE_PATTERN.matches(state)) return AppReturnCheck.Invalid
        return if (allowed(uri)) AppReturnCheck.Valid(AppReturn(uri, state)) else AppReturnCheck.Invalid
    }

    override fun withTarget(
        url: String,
        target: AppReturn?,
    ): String {
        if (target == null) return url
        return UriComponentsBuilder
            .fromUriString(url)
            .queryParam(AppReturn.RETURN_TO, target.uri)
            .queryParam(AppReturn.STATE, target.state)
            .encode()
            .build()
            .toUriString()
    }

    override fun location(
        target: AppReturn,
        param: String,
        value: String,
    ): String =
        UriComponentsBuilder
            .fromUriString(target.uri)
            .queryParam(param, value)
            .queryParam(AppReturn.STATE, target.state)
            .encode()
            .build()
            .toUriString()

    /** Exactly one of the phone client's registered redirect URIs (as registered: http ones are already gone behind https). */
    private fun allowed(uri: String): Boolean {
        val scheme = uri.substringBefore("://", "").lowercase()
        if (scheme.isEmpty() || scheme in WEB_SCHEMES) return false
        val registered = clients.findByClientId(props.clients.mobile.id)?.redirectUris ?: return false
        return uri in registered
    }

    private companion object {
        val WEB_SCHEMES = setOf("http", "https")
    }
}
