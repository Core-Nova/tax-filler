package bg.taxfiller.identity.service

import bg.taxfiller.identity.config.IdentityProperties
import bg.taxfiller.identity.model.OneTimeTokens
import bg.taxfiller.identity.repository.PasswordResetRepository
import org.springframework.stereotype.Service
import java.time.Duration
import java.time.Instant

/**
 * Window limits for reset requests: so many per typed address and so many per client address in the window. Keys are
 * SHA-256 hashes, so no address is stored. Unknown addresses count like known ones, so the limit tells nothing about
 * whether an account exists. Counters live in the database, so every replica sees the same numbers.
 */
@Service
class PasswordResetRateLimiter(
    private val hits: PasswordResetRepository,
    private val props: IdentityProperties,
) {
    /** True and records the request when both limits allow it; false (nothing recorded) when either is used up. */
    fun tryAcquire(
        email: String,
        clientIp: String?,
        now: Instant,
    ): Boolean {
        hits.purgeHitsBefore(now.minus(Duration.ofDays(1)))
        val since = now.minus(Duration.ofMinutes(props.passwordReset.windowMinutes))
        val addressKey = OneTimeTokens.hash("address:$email")
        val ipKey = OneTimeTokens.hash("ip:${clientIp ?: "unknown"}")
        val addressOk = hits.hitsSince(SCOPE_ADDRESS, addressKey, since) < props.passwordReset.perAddressLimit
        val ipOk = hits.hitsSince(SCOPE_IP, ipKey, since) < props.passwordReset.perIpLimit
        if (!addressOk || !ipOk) return false
        hits.recordHit(SCOPE_ADDRESS, addressKey, now)
        hits.recordHit(SCOPE_IP, ipKey, now)
        return true
    }

    private companion object {
        const val SCOPE_ADDRESS = "reset_address"
        const val SCOPE_IP = "reset_ip"
    }
}
