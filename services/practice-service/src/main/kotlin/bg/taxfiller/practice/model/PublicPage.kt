package bg.taxfiller.practice.model

import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus
import java.time.Instant
import java.util.UUID

/**
 * A firm's public page (AF56): whether it is open, its address (`slug`), the firm's texts per language (`bg`, `en`),
 * the catalogue services it shows, who owns the leads it brings and who hears of them, and whether the individual
 * proposal comes with a power of attorney. [version] 0 is a firm that set nothing yet.
 */
data class PublicPage(
    val enabled: Boolean,
    val slug: String?,
    val intro: Map<String, String>,
    val howItWorks: Map<String, String>,
    val serviceIds: List<UUID>,
    val leadOwnerId: UUID?,
    val notifyMemberIds: List<UUID>,
    val poaWithProposal: Boolean,
    val version: Int,
    val updatedAt: Instant?,
    /** The member who last saved the page (token `act`, else `sub`); null before the first save. */
    val updatedBy: String? = null,
) {
    companion object {
        val NONE = PublicPage(false, null, emptyMap(), emptyMap(), emptyList(), null, emptyList(), false, 0, null)
    }
}

/** A catalogue service as the public page shows it: only `live` ones, with the default fee as a decimal string. */
data class PublicService(
    val id: UUID,
    val key: String,
    val name: String,
    val description: String?,
    val recurrence: String?,
    val feeAmount: String?,
    val feeCurrency: String?,
)

/** What the tokenless read of a page answers: the page, the firm's branding when it has it on, and its live services. */
data class PublicFirmPage(
    val firmId: UUID,
    val page: PublicPage,
    val branding: Branding?,
    val services: List<PublicService>,
    val signUpOpen: Boolean,
)

/**
 * identity's self sign-up as practice reads it: the person's account ([userId]), the firm they signed up with, their
 * address and name (personal data: into the records only, never a log or an event) and their optional news consent.
 * [newsConsent] is null when identity does not send it (an older identity), read as no consent.
 */
class SelfSignupDetails(
    val signupId: UUID,
    val userId: UUID,
    val firmId: UUID,
    val email: String,
    val displayName: String?,
    val newsConsent: Boolean?,
    val newsConsentVersion: String?,
) {
    override fun toString(): String = "SelfSignupDetails($signupId)"
}

/** 409 `slug_taken`: another firm's page has this address. */
class SlugTakenException : ProblemException(HttpStatus.CONFLICT, "slug_taken", "Another firm uses this page address")

/** identity-service could not answer for a sign-up; the consumer retries the event. */
class SelfSignupUnavailableException(
    reason: String,
) : RuntimeException("self sign-up read unavailable: $reason")

/** A contact's last decision on the firm's news (AF56): `given` or `withdrawn`, the text version and when. */
data class ConsentDecision(
    val decision: String,
    val textVersion: String,
    val decidedAt: Instant,
)
