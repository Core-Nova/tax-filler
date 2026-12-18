package bg.taxfiller.identity.service

import bg.taxfiller.identity.config.IdentityProperties
import bg.taxfiller.identity.model.ExternalProvider
import bg.taxfiller.identity.model.LinkStart
import bg.taxfiller.identity.model.OneTimeTokens
import bg.taxfiller.identity.model.SignInMethods
import bg.taxfiller.identity.model.StaffRoles
import bg.taxfiller.identity.model.TokenTimes
import bg.taxfiller.identity.repository.ExternalIdentityRepository
import bg.taxfiller.identity.repository.UserRepository
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.time.Duration
import java.util.UUID

/** Why linking Google cannot start (GS07). */
enum class LinkStartRefusal { UNAVAILABLE, NOT_ALLOWED, ALREADY_LINKED, NOT_FOUND, REAUTHENTICATION_REQUIRED }

/** What unlinking did. */
enum class UnlinkOutcome { UNLINKED, NOT_LINKED, LAST_METHOD, REAUTHENTICATION_REQUIRED }

/** A link start: either the address to open, or why not. */
data class LinkStartResult(
    val start: LinkStart? = null,
    val refusal: LinkStartRefusal? = null,
)

/**
 * The owner's sign-in methods (GS07): the list, starting a Google link with a one-time ticket, and unlinking, which is refused
 * while Google is the only way in (no password). Link and unlink send the `sign_in_method_changed` security mail. Both need a
 * recent sign-in of the session asking (G17, [RecentSignIn]).
 */
@Suppress("LongParameterList") // constructor injection of the collaborators of one flow
@Service
class SignInMethodService(
    private val users: UserRepository,
    private val links: ExternalIdentityRepository,
    private val availability: ExternalSignInAvailability,
    private val notices: SecurityNotifier,
    private val props: IdentityProperties,
    private val recent: RecentSignIn,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(SignInMethodService::class.java)

    /** Null for an unknown or deleted account. */
    fun methods(userId: UUID): SignInMethods? {
        val user = users.findById(userId) ?: return null
        return SignInMethods(user.hasPassword, links.linksOf(userId))
    }

    fun googleAvailable(): Boolean = availability.google()

    /**
     * A ticket for `/login/google/link` (32 random bytes, only the SHA-256 stored, single use, [IdentityProperties.Google.linkTicketMinutes]).
     * The page also needs an identity session of the same account, so a ticket opened in someone else's browser links nothing.
     */
    @Transactional
    fun startGoogleLink(
        userId: UUID,
        sessionId: String?,
    ): LinkStartResult {
        if (!availability.google()) return LinkStartResult(refusal = LinkStartRefusal.UNAVAILABLE)
        users.findById(userId) ?: return LinkStartResult(refusal = LinkStartRefusal.NOT_FOUND)
        if (StaffRoles.hasAny(users.roles(userId))) return LinkStartResult(refusal = LinkStartRefusal.NOT_ALLOWED)
        if (links.linksOf(userId).any { it.provider == ExternalProvider.GOOGLE }) {
            return LinkStartResult(refusal = LinkStartRefusal.ALREADY_LINKED)
        }
        if (!recent.isRecent(userId, sessionId)) return LinkStartResult(refusal = LinkStartRefusal.REAUTHENTICATION_REQUIRED)
        val ticket = OneTimeTokens.generate()
        val now = clock.instant()
        val until = now.plus(Duration.ofMinutes(props.google.linkTicketMinutes))
        users.saveToken(OneTimeTokens.hash(ticket), userId, PURPOSE_LINK, TokenTimes(now, until))
        return LinkStartResult(LinkStart("${props.issuer.trimEnd('/')}$LINK_PATH?ticket=$ticket", until))
    }

    /** True when [ticket] is open and belongs to [userId]; nothing is used up. */
    fun ticketIsOpen(
        userId: UUID,
        ticket: String,
    ): Boolean = users.openTokenOwner(OneTimeTokens.hash(ticket), PURPOSE_LINK) == userId

    /** Uses the ticket up when it is open and belongs to [userId]. */
    @Transactional
    fun redeemTicket(
        userId: UUID,
        ticket: String,
    ): Boolean {
        val hash = OneTimeTokens.hash(ticket)
        if (users.openTokenOwner(hash, PURPOSE_LINK) != userId) return false
        return users.consumeToken(hash, PURPOSE_LINK) == userId
    }

    /** Removes the Google link; refused while the account has no password, because Google would be its only way in. */
    @Transactional
    fun unlinkGoogle(
        userId: UUID,
        sessionId: String?,
    ): UnlinkOutcome {
        val user = users.findById(userId) ?: return UnlinkOutcome.NOT_LINKED
        if (links.linksOf(userId).none { it.provider == ExternalProvider.GOOGLE }) return UnlinkOutcome.NOT_LINKED
        if (!user.hasPassword) return UnlinkOutcome.LAST_METHOD
        if (!recent.isRecent(userId, sessionId)) return UnlinkOutcome.REAUTHENTICATION_REQUIRED
        links.unlink(userId, ExternalProvider.GOOGLE)
        notices.signInMethodChanged(userId, user.email, clock.instant(), linked = false)
        log.info("outside sign-in unlinked {} provider=google", userId)
        return UnlinkOutcome.UNLINKED
    }

    companion object {
        const val PURPOSE_LINK = "link_google"
        const val LINK_PATH = "/login/google/link"
    }
}
