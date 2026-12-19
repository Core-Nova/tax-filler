package bg.taxfiller.identity.dto

import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.Size
import java.time.Instant

/** Body of `PUT /v1/users/me/phone` (AF21): the number in E.164 (`+359...`), checked strictly in the service. */
data class PhoneNumberRequest(
    @field:NotBlank @field:Size(max = 16) val number: String?,
) {
    /** Never prints the number. */
    override fun toString(): String = "PhoneNumberRequest(***)"
}

/** Body of `POST /v1/users/me/phone/confirm`: the code texted to the number. */
data class PhoneCodeRequest(
    @field:NotBlank @field:Size(max = 12) val code: String?,
) {
    /** Never prints the code. */
    override fun toString(): String = "PhoneCodeRequest(***)"
}

/** The owner's number: null when none; `verified` once its code was confirmed; `codeExpiresAt` while a code works. */
data class PhoneStatusDto(
    val number: String?,
    val verified: Boolean,
    val verifiedAt: Instant?,
    val codeExpiresAt: Instant?,
) {
    /** Never prints the number. */
    override fun toString(): String = "PhoneStatusDto(verified=$verified)"
}

/** A code was texted (or the number had too many lately: the answer is the same). */
data class PhoneCodeSentDto(
    val expiresAt: Instant,
    val resendAfter: Instant,
    val status: String = "code_sent",
)
