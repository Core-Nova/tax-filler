package bg.taxfiller.identity.dto

import jakarta.validation.constraints.Size
import java.time.Instant

/** One way into the account: `password`, or `google` with the time it was linked. Never the provider's subject id. */
data class SignInMethodDto(
    val method: String,
    val linkedAt: Instant?,
)

/** `GET /v1/users/me/sign-in-methods` (GS07): the methods, and whether Google can be linked here now. */
data class SignInMethodsDto(
    val methods: List<SignInMethodDto>,
    val googleAvailable: Boolean,
)

/** `POST /v1/users/me/sign-in-methods/google`: the identity page the browser opens to link Google, and until when it works. */
data class LinkStartDto(
    val url: String,
    val expiresAt: Instant,
)

/**
 * Optional body of the two Google step starts (`POST /v1/users/me/sign-in-methods/google`, `POST /v1/users/me/reauthentication`):
 * the phone app asks to be sent back to one of its registered redirect URIs with its own [state]. Checked by `AppReturnPolicy`.
 */
data class AppReturnRequest(
    @field:Size(max = 200) val returnTo: String? = null,
    @field:Size(max = 128) val state: String? = null,
) {
    /** Never prints the state. */
    override fun toString(): String = "AppReturnRequest(***)"
}
