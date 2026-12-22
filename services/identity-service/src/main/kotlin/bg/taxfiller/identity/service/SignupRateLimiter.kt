package bg.taxfiller.identity.service

import bg.taxfiller.identity.config.IdentityProperties
import bg.taxfiller.identity.model.FeatureFlags
import bg.taxfiller.identity.model.OneTimeTokens
import bg.taxfiller.identity.repository.PasswordResetRepository
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Service
import java.time.Clock
import java.time.Duration

/**
 * AF56: sign-ups are rate limited while `portal.self_signup` is on (the firm's public page puts the sign-up form in
 * front of anyone). So many per typed address and so many per client address in the window ([IdentityProperties.SignupLimits]).
 * Keys are SHA-256 hashes, so no address is stored, and an unknown address counts like a known one: the limit tells
 * nothing about who has an account. The caller answers the same 202 either way. Off: every sign-up is let through as before.
 */
@Service
class SignupRateLimiter(
    private val hits: PasswordResetRepository,
    private val props: IdentityProperties,
    private val flags: FeatureFlags,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(SignupRateLimiter::class.java)

    /** True and records the sign-up when both limits allow it; false (nothing recorded) when either is used up. */
    fun tryAcquire(
        email: String,
        clientIp: String?,
    ): Boolean {
        if (!flags.enabled(FeatureFlags.SELF_SIGNUP)) return true
        val now = clock.instant()
        val limits = props.signupLimits
        hits.purgeHitsBefore(now.minus(Duration.ofDays(1)))
        val since = now.minus(Duration.ofMinutes(limits.windowMinutes))
        val addressKey = OneTimeTokens.hash("signup-address:$email")
        val ipKey = OneTimeTokens.hash("signup-ip:${clientIp ?: "unknown"}")
        val addressOk = hits.hitsSince(SCOPE_ADDRESS, addressKey, since) < limits.perAddressLimit
        val ipOk = hits.hitsSince(SCOPE_IP, ipKey, since) < limits.perIpLimit
        if (!addressOk || !ipOk) {
            log.info("sign-up limited address={} client={}", !addressOk, !ipOk)
            return false
        }
        hits.recordHit(SCOPE_ADDRESS, addressKey, now)
        hits.recordHit(SCOPE_IP, ipKey, now)
        return true
    }

    private companion object {
        const val SCOPE_ADDRESS = "signup_address"
        const val SCOPE_IP = "signup_ip"
    }
}
