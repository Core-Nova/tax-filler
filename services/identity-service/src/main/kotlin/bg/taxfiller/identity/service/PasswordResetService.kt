package bg.taxfiller.identity.service

import bg.taxfiller.identity.UserRepository
import bg.taxfiller.identity.UserService
import bg.taxfiller.identity.model.OneTimeTokens
import bg.taxfiller.identity.repository.PasswordResetRepository
import bg.taxfiller.web.ProblemException
import org.slf4j.LoggerFactory
import org.springframework.http.HttpStatus
import org.springframework.security.crypto.password.PasswordEncoder
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock

/**
 * Password reset (D12). A request answers the same for every address; a confirmation turns a single-use token into a
 * new password and ends every session of the account.
 */
@Suppress("LongParameterList") // constructor injection of the collaborators of one flow
@Service
class PasswordResetService(
    private val users: UserRepository,
    private val resets: PasswordResetRepository,
    private val limiter: PasswordResetRateLimiter,
    private val encoder: PasswordEncoder,
    private val links: PasswordResetLinks,
    private val sessions: UserSessions,
    private val notices: SecurityNotifier,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(PasswordResetService::class.java)

    /**
     * Returns nothing on purpose. A token is generated and hashed whether or not the account exists, and the limiter and
     * the account lookup run for every address, so the call looks the same from outside. Only a verified, not deleted
     * account within the limits gets a token (older open ones are ended) and an email.
     */
    @Transactional
    fun request(
        rawEmail: String,
        clientIp: String?,
    ) {
        val email = rawEmail.trim().lowercase()
        val token = OneTimeTokens.generate()
        val tokenHash = OneTimeTokens.hash(token)
        val now = clock.instant()
        val allowed = limiter.tryAcquire(email, clientIp, now)
        val user = users.findByEmail(email)
        if (!allowed || user == null || !user.emailVerified) return
        links.issue(user, token to tokenHash, now)
        log.info("password reset requested {}", user.id)
    }

    /**
     * Sets the new password. The token is checked first (a bad token is `invalid_token` whatever the password), then the
     * password policy; a weak password rolls the transaction back, so the token stays usable. On success the failed-login
     * lock is cleared, other open reset tokens are ended and every session of the account is revoked.
     */
    @Transactional
    fun confirm(
        token: String,
        newPassword: String,
    ) {
        val userId = resets.consume(OneTimeTokens.hash(token), clock.instant()) ?: throw invalidToken()
        val user = users.findById(userId) ?: throw invalidToken()
        if (!UserService.isAcceptablePassword(newPassword, user.email.lowercase())) throw WeakPasswordForReset()
        users.updatePasswordHash(userId, encoder.encode(newPassword))
        users.resetFailedLogins(userId)
        resets.invalidateOpen(userId, clock.instant())
        val ended = sessions.revokeAll(userId)
        notices.passwordChanged(userId, user.email, clock.instant())
        log.info("password reset done {} sessions_ended={}", userId, ended)
    }

    private fun invalidToken() = ProblemException(HttpStatus.BAD_REQUEST, "invalid_token", "This link is not valid any more")
}

/** The new password does not meet the policy; the transaction rolls back so the token is not spent. */
class WeakPasswordForReset : RuntimeException("weak password")
