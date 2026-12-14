package bg.taxfiller.identity.dto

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
