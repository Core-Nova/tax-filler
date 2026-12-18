package bg.taxfiller.identity.service

import bg.taxfiller.identity.UserRepository
import bg.taxfiller.identity.UserService
import bg.taxfiller.identity.repository.PasswordResetRepository
import bg.taxfiller.web.ConflictException
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.ProblemException
import org.slf4j.LoggerFactory
import org.springframework.http.HttpStatus
import org.springframework.security.crypto.password.PasswordEncoder
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.util.UUID

/**
 * "Change password" while signed in (G17a). The current password is not asked: a sign-in of this session within the last
 * few minutes ([RecentSignIn]) is the proof, as for the other account changes. The new password meets the registration
 * rules; afterwards every other session ends, this one stays, and the owner gets the `password_changed` notice.
 */
@Suppress("LongParameterList") // constructor injection of the collaborators of one flow
@Service
class PasswordChangeService(
    private val users: UserRepository,
    private val resets: PasswordResetRepository,
    private val recent: RecentSignIn,
    private val sessions: UserSessions,
    private val notices: SecurityNotifier,
    private val encoder: PasswordEncoder,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(PasswordChangeService::class.java)

    /**
     * Sets [newPassword] for [userId] signed in through session [sessionId]; returns the other sessions that ended. 409
     * `no_password` for an account without one (it sets one through the reset), 400 `weak_password`, 403
     * `reauthentication_required` without a recent sign-in. Open reset links end too: the password they were for is gone.
     */
    @Transactional
    fun change(
        userId: UUID,
        sessionId: String?,
        newPassword: String,
    ): List<String> {
        val user = users.findById(userId) ?: throw NotFoundException("user_not_found")
        if (!user.hasPassword) throw ConflictException("no_password", "The account has no password")
        if (!UserService.isAcceptablePassword(newPassword, user.email.lowercase())) {
            throw ProblemException(HttpStatus.BAD_REQUEST, "weak_password", "Choose a longer or less common password")
        }
        recent.require(userId, sessionId)
        val keep = checkNotNull(sessionId) // a recent sign-in always has a session
        val now = clock.instant()
        users.updatePasswordHash(userId, encoder.encode(newPassword))
        users.resetFailedLogins(userId)
        resets.invalidateOpen(userId, now)
        val ended = sessions.revokeOthers(userId, keep)
        notices.passwordChanged(userId, user.email, now)
        log.info("password changed by its owner {} sessions_ended={}", userId, ended.size)
        return ended
    }
}
