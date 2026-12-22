package bg.taxfiller.identity.model

import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus
import java.time.Instant
import java.util.UUID

/**
 * Where a sign-up came from (AF56, flag `portal.self_signup`): a firm's public page at [pageVersion]. [slug] is the page
 * address as the caller sent it, kept for the firm's records only (never put in a mail: it is not checked against the firm); [displayName] the name the person typed (personal data: sealed
 * at rest, never logged, given to practice-service only); [newsConsent] the optional tick for the firm's news, which
 * practice-service records. [toString] names no personal data.
 */
class SignupOrigin(
    val firmId: UUID,
    val pageVersion: Int,
    val slug: String?,
    val displayName: String?,
    val newsConsent: Boolean,
) {
    override fun toString(): String = "SignupOrigin(firm=$firmId, pageVersion=$pageVersion)"

    companion object {
        const val KIND_FIRM_PAGE = "firm_page"

        /** The page address as practice-service accepts it. */
        val SLUG = Regex("^[a-z0-9][a-z0-9-]{1,46}[a-z0-9]$")
        const val MAX_DISPLAY_NAME = 200
    }
}

/** A stored origin row; the display name stays sealed here. */
data class SignupOriginRecord(
    val id: UUID,
    val userId: UUID,
    val firmId: UUID,
    val pageVersion: Int,
    val slug: String?,
    val displayNameCipher: String?,
    val newsConsent: Boolean,
    val verifiedAt: Instant?,
    val joinedAt: Instant?,
)

/** What practice-service reads for one verified sign-up. Personal data: never logged ([toString] gives the id only). */
class SelfSignupDetails(
    val signupId: UUID,
    val userId: UUID,
    val firmId: UUID,
    val email: String,
    val displayName: String?,
    val newsConsent: Boolean,
) {
    override fun toString(): String = "SelfSignupDetails($signupId)"
}

/** The ids `identity.firm.self_signup_verified.v1` carries: nothing else. */
data class SelfSignupVerified(
    val signupId: UUID,
    val userId: UUID,
    val firmId: UUID,
    val pageVersion: Int,
)

/** 409 `already_member`: the person is (or was) a member of the firm, so they cannot join it as a client. */
class AlreadyMemberException : ProblemException(HttpStatus.CONFLICT, "already_member", "You are a member of this firm")

/** 410 `gone`: the sign-up has been taken up (the person is a contact now); nothing more is given out. */
class SelfSignupGoneException : ProblemException(HttpStatus.GONE, "gone", "This sign-up has been taken up")

/** 403 `email_not_verified`: a join needs a verified address. */
class UnverifiedEmailException : ProblemException(HttpStatus.FORBIDDEN, "email_not_verified", "Verify your e-mail address first")

/** 400 `invalid_origin`: the origin of a sign-up is not one this service knows (the field named, never its value). */
class InvalidOriginException(
    field: String,
) : ProblemException(HttpStatus.BAD_REQUEST, "invalid_origin", "The sign-up origin is not valid", "field: $field")
