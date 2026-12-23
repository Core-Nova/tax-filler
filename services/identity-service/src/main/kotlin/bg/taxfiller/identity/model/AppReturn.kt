package bg.taxfiller.identity.model

import java.io.Serializable

/**
 * Where a Google step started in the phone app (deletion re-authentication, link) ends: one of the phone app's registered
 * redirect URIs ([uri], e.g. `taxfiller://auth/callback`) and the app's own random [state], which identity sends back
 * unchanged so the app can tell the answer belongs to the step it opened. Kept in the server-side session between the
 * identity page and Google's callback; the way back carries the result code only, never a token.
 */
data class AppReturn(
    val uri: String,
    val state: String,
) : Serializable {
    /** Never prints the state. */
    override fun toString(): String = "AppReturn(***)"

    companion object {
        private const val serialVersionUID = 1L

        /** The query names on identity's page addresses and on the way back. */
        const val RETURN_TO = "return_to"
        const val STATE = "state"

        /** What a state may look like: URL-safe, long enough to be unguessable, short enough for a query. */
        val STATE_PATTERN = Regex("^[A-Za-z0-9_-]{22,128}$")
    }
}

/** The return target asked for with a Google step: none (the web app's security page), a valid one, or a refused one. */
sealed interface AppReturnCheck {
    data object None : AppReturnCheck

    data class Valid(
        val target: AppReturn,
    ) : AppReturnCheck

    data object Invalid : AppReturnCheck
}
