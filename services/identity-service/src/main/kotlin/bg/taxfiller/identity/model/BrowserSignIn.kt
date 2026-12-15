package bg.taxfiller.identity.model

import java.io.Serializable
import java.time.Instant

/**
 * What identity's HTTP session remembers about the sign-in it holds (single sign-on): whose it is, when it was made, and
 * every authorization (the `sid` of the client's tokens) it has handed a code for. Ending any of those authorizations, or
 * every session of the person after [signedInAt], makes the browser session unusable.
 */
data class BrowserSignIn(
    val userId: String,
    val signedInAt: Instant,
    val authorizations: Set<String> = emptySet(),
) : Serializable {
    fun withAuthorization(authorizationId: String): BrowserSignIn = copy(authorizations = authorizations + authorizationId)

    private companion object {
        private const val serialVersionUID = 1L
    }
}
