package bg.taxfiller.identity.dto

import jakarta.validation.constraints.Email
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.Size
import java.time.Instant

/** Body of `POST /v1/users/me/password` (G17a): the new password; a recent sign-in stands in for the current one. */
data class PasswordChangeRequest(
    @field:NotBlank @field:Size(max = 128) val newPassword: String?,
) {
    /** Never prints the password. */
    override fun toString(): String = "PasswordChangeRequest(***)"
}

/** Body of `POST /v1/users/me/email-change` (G17a): the address the account is to get. */
data class EmailChangeRequest(
    @field:NotBlank @field:Email @field:Size(max = 254) val email: String?,
) {
    /** Never prints the address. */
    override fun toString(): String = "EmailChangeRequest(***)"
}

/** Body of `POST /v1/users/me/email-change/confirm` (G17a): the token of the link sent to the new address. */
data class EmailChangeConfirmRequest(
    @field:NotBlank @field:Size(max = 200) val token: String?,
) {
    /** Never prints the token. */
    override fun toString(): String = "EmailChangeConfirmRequest(***)"
}

/** The same answer for every accepted request: a link went out if the address can be used, and until when it works. */
data class EmailChangeRequestedDto(
    val expiresAt: Instant,
    val status: String = "verification_sent",
)
