package bg.taxfiller.identity.event

import bg.taxfiller.identity.repository.UserRepository
import bg.taxfiller.messaging.LoginFailureReason
import org.slf4j.LoggerFactory
import org.springframework.context.event.EventListener
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken
import org.springframework.security.authentication.event.AuthenticationFailureBadCredentialsEvent
import org.springframework.security.authentication.event.AuthenticationFailureDisabledEvent
import org.springframework.security.authentication.event.AuthenticationFailureLockedEvent
import org.springframework.security.authentication.event.AuthenticationSuccessEvent
import org.springframework.stereotype.Component
import java.time.Duration
import java.time.Instant
import java.util.UUID

/**
 * Counts failed sign-ins per account and locks it for a while after too many, and announces each failure
 * (`user.login_failed`, outbox) with the account id when there is one and a reason code, never the typed address.
 */
@Component
class LoginAttemptListener(
    private val users: UserRepository,
    private val events: UserEventRecorder,
) {
    private val log = LoggerFactory.getLogger(LoginAttemptListener::class.java)

    @EventListener
    fun onFailure(event: AuthenticationFailureBadCredentialsEvent) {
        val typed = event.authentication.name ?: return
        val user = users.findByEmail(typed.trim())
        // a wrong password during a lock does not stretch it: the lock runs 15 minutes from the fifth failure
        if (user != null && !user.isLocked(Instant.now())) users.recordFailedLogin(user.id, MAX_FAILURES, LOCK_FOR)
        announce(user?.id, LoginFailureReason.BAD_CREDENTIALS)
    }

    @EventListener
    fun onLocked(event: AuthenticationFailureLockedEvent) {
        announce(
            event.authentication.name
                ?.let { users.findByEmail(it.trim()) }
                ?.id,
            LoginFailureReason.LOCKED,
        )
    }

    @EventListener
    fun onUnverified(event: AuthenticationFailureDisabledEvent) {
        announce(
            event.authentication.name
                ?.let { users.findByEmail(it.trim()) }
                ?.id,
            LoginFailureReason.UNVERIFIED,
        )
    }

    /**
     * Only an accepted password of the sign-in form clears the count. Every call with a bearer token (JWT, the BFF's calls),
     * every client authentication at the token endpoint and every Google sign-in publishes this event too; letting them clear
     * it would lift a lock with the owner's next API call, and make the five wrong deletion confirmations never add up.
     */
    @EventListener
    fun onSuccess(event: AuthenticationSuccessEvent) {
        if (event.authentication !is UsernamePasswordAuthenticationToken) return
        val id = runCatching { UUID.fromString(event.authentication.name) }.getOrNull() ?: return
        users.resetFailedLogins(id)
    }

    /** A lost announcement must not turn a failed sign-in into a server error. */
    private fun announce(
        userId: UUID?,
        reason: String,
    ) {
        try {
            events.loginFailed(userId, reason)
        } catch (e: Exception) {
            log.warn("login.failed not recorded reason={} error={}", reason, e.javaClass.simpleName)
        }
    }

    companion object {
        const val MAX_FAILURES = 5
        val LOCK_FOR: Duration = Duration.ofMinutes(15)
    }
}
