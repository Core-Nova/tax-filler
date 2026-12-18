package bg.taxfiller.identity.dto

import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.Size
import java.time.Instant

/** Body of `POST /v1/users/me/reauthentication/password` (G17): the current password, typed again. */
data class PasswordReauthenticationRequest(
    @field:NotBlank @field:Size(max = 128) val password: String?,
) {
    /** Never prints the password. */
    override fun toString(): String = "PasswordReauthenticationRequest(***)"
}

/** Until when this session counts as signed in recently. */
data class RecentSignInDto(
    val recentUntil: Instant,
)

/** The sessions `sign-out-others` ended (their ids, so the BFF can end its own sessions of them too). */
data class EndedSessionsDto(
    val ended: List<String>,
)
