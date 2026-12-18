package bg.taxfiller.identity.service

import bg.taxfiller.identity.config.IdentityProperties
import bg.taxfiller.identity.entity.EmailChangeEntity
import bg.taxfiller.identity.model.OneTimeTokens
import bg.taxfiller.identity.repository.EmailChangeRepository
import bg.taxfiller.identity.repository.PasswordResetRepository
import bg.taxfiller.identity.repository.UserRepository
import bg.taxfiller.web.ConflictException
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.ProblemException
import org.slf4j.LoggerFactory
import org.springframework.dao.DuplicateKeyException
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID

/** The mail collaborators of an e-mail change: the confirmation to the new address and the notice to the old one. */
data class EmailChangeMail(
    val confirmations: EmailChangeNotifier,
    val notices: SecurityNotifier,
)

/**
 * "Change e-mail" (G17a). A request needs a recent sign-in ([RecentSignIn]) and sends a single-use link (24 h) to the NEW
 * address; opening it while signed in to the same account switches the address, ends every other session and sends the
 * `email_changed_notice` to the OLD address. Like registration, the answer to a request is the same whether or not
 * another account has the address: a taken address simply gets no link.
 */
@Suppress("LongParameterList") // constructor injection of the collaborators of one flow
@Service
class EmailChangeService(
    private val users: UserRepository,
    private val changes: EmailChangeRepository,
    private val recent: RecentSignIn,
    private val sessions: UserSessions,
    private val mail: EmailChangeMail,
    private val resets: PasswordResetRepository,
    private val props: IdentityProperties,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(EmailChangeService::class.java)

    /**
     * Starts a change of [userId]'s address to [rawEmail]; returns when the link stops working. 400 `same_email` for the
     * address the account already has, 403 `reauthentication_required` without a recent sign-in of [sessionId], 429
     * `too_many_requests` past the account's own limit. An address another account has, or one asked for too often
     * lately (by anyone), gets no mail, and the answer does not say so. A new request ends the older open one.
     */
    @Transactional
    fun request(
        userId: UUID,
        sessionId: String?,
        rawEmail: String,
    ): Instant {
        val email = rawEmail.trim().lowercase()
        val user = users.findById(userId) ?: throw NotFoundException("user_not_found")
        if (email == user.email.lowercase()) {
            throw ProblemException(HttpStatus.BAD_REQUEST, "same_email", "This is already the account's e-mail")
        }
        recent.require(userId, sessionId)
        val now = clock.instant()
        changes.purgeBefore(now.minus(KEEP_FOR))
        if (changes.requestsSince(userId, now.minus(WINDOW)) >= PER_ACCOUNT_LIMIT) {
            throw ProblemException(HttpStatus.TOO_MANY_REQUESTS, "too_many_requests", "Try again later")
        }
        val sendable = changes.requestsToAddressSince(email, now.minus(WINDOW)) < PER_ADDRESS_LIMIT && users.findByEmail(email) == null
        val token = OneTimeTokens.generate()
        val expiresAt = now.plus(LIFETIME)
        changes.endOpen(userId, now)
        changes.insert(EmailChangeEntity(UUID.randomUUID(), userId, email, expiresAt), OneTimeTokens.hash(token), now)
        if (sendable) mail.confirmations.requestConfirmation(userId, email, link(token), lastDay(expiresAt))
        log.info("email change requested {}", userId)
        return expiresAt
    }

    /**
     * Confirms the change behind [token] for [userId], signed in through [sessionId]; returns the other sessions that
     * ended. 400 `invalid_token` for an unknown, used, replaced, expired or another account's link; 409 `email_unavailable`
     * when another account took the address meanwhile; 409 `session_required` without a session.
     */
    @Transactional
    fun confirm(
        userId: UUID,
        sessionId: String?,
        token: String,
    ): List<String> {
        if (sessionId.isNullOrBlank()) throw ConflictException("session_required", "A signed-in session is required")
        val now = clock.instant()
        val change = changes.findOpen(userId, OneTimeTokens.hash(token), now) ?: throw invalidToken()
        val user = users.findById(userId) ?: throw NotFoundException("user_not_found")
        if (users.findByEmail(change.newEmail) != null) throw unavailable()
        if (!changes.markConfirmed(change.id, now)) throw invalidToken()
        val changed =
            try {
                users.changeEmail(userId, change.newEmail)
            } catch (_: DuplicateKeyException) {
                throw unavailable()
            }
        if (!changed) throw NotFoundException("user_not_found")
        resets.invalidateOpen(userId, now)
        val ended = sessions.revokeOthers(userId, sessionId)
        mail.notices.emailChanged(userId, user.email, now)
        log.info("email changed by its owner {} sessions_ended={}", userId, ended.size)
        return ended
    }

    private fun link(token: String) = "${props.publicBaseUrl.trimEnd('/')}$CONFIRM_PATH?$TOKEN_PARAM=$token"

    private fun lastDay(expiresAt: Instant): LocalDate = expiresAt.atZone(ZoneId.of(SOFIA)).toLocalDate()

    private fun invalidToken() = ProblemException(HttpStatus.BAD_REQUEST, "invalid_token", "This link is not valid any more")

    private fun unavailable() = ConflictException("email_unavailable", "This address cannot be used")

    companion object {
        /** The account screen of the app, which confirms the change when the owner is signed in. */
        const val CONFIRM_PATH = "/account"
        const val TOKEN_PARAM = "emailChange"
        const val PER_ACCOUNT_LIMIT = 3
        const val PER_ADDRESS_LIMIT = 3
        private const val SOFIA = "Europe/Sofia"
        val LIFETIME: Duration = Duration.ofHours(24)
        val WINDOW: Duration = Duration.ofHours(1)
        val KEEP_FOR: Duration = Duration.ofDays(2)
    }
}
