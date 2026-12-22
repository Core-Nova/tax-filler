package bg.taxfiller.identity.service

import bg.taxfiller.identity.event.SelfSignupEventRecorder
import bg.taxfiller.identity.model.FeatureFlags
import bg.taxfiller.identity.model.OneTimeTokens
import bg.taxfiller.identity.model.SignUpConsents
import bg.taxfiller.identity.model.SignupOrigin
import bg.taxfiller.identity.model.UserRecord
import bg.taxfiller.identity.repository.PasswordResetRepository
import bg.taxfiller.identity.repository.SignupOriginRepository
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Component
import java.time.Clock
import java.time.Duration
import java.util.UUID

/**
 * What a sign-up with an origin (AF56) does besides making the account. All of it in the sign-up's or the verification's
 * transaction; none of it changes the answer of `POST /v1/users`.
 */
interface SignupOrigins {
    /** A new or still unverified account: [origin] waits for the verification (replacing an older one). */
    fun keepWaiting(
        userId: UUID,
        origin: SignupOrigin,
    )

    /** A verified account's address was used: no account change, the `firm_join_existing` mail within the limits. */
    fun toldToJoin(
        account: UserRecord,
        origin: SignupOrigin,
    )

    /** The account's address was verified: its waiting origin, if any, becomes `identity.firm.self_signup_verified.v1`. */
    fun verified(userId: UUID)
}

/**
 * The steps of a sign-up besides the account row: the consents (D15), the origin of a firm's page and the sign-up
 * limits (AF56).
 */
@Component
class SignUpSteps(
    val consents: SignUpConsents,
    val origins: SignupOrigins,
    val limiter: SignupRateLimiter,
)

/**
 * [SignupOrigins] behind `portal.self_signup`: off, nothing is kept, mailed or announced. An origin naming a firm identity
 * does not know is dropped (the sign-up goes on as without one). The display name is sealed with the [SecretCipher]
 * before it is stored. Never logs a name or an address.
 */
class SelfSignupService(
    private val origins: SignupOriginRepository,
    private val cipher: SecretCipher,
    private val events: SelfSignupEventRecorder,
    private val joinMail: FirmJoinNotifier,
    private val hits: PasswordResetRepository,
    private val flags: FeatureFlags,
    private val clock: Clock,
) : SignupOrigins {
    private val log = LoggerFactory.getLogger(SelfSignupService::class.java)

    override fun keepWaiting(
        userId: UUID,
        origin: SignupOrigin,
    ) {
        if (!on() || !origins.firmExists(origin.firmId)) return
        origins.saveWaiting(userId, origin, origin.displayName?.let(cipher::encrypt), clock.instant())
    }

    override fun toldToJoin(
        account: UserRecord,
        origin: SignupOrigin,
    ) {
        val slug = origin.slug
        if (!on() || slug == null || !origins.firmExists(origin.firmId)) return
        val now = clock.instant()
        val key = OneTimeTokens.hash("join:${account.id}")
        val lastMinute = hits.hitsSince(MAIL_SCOPE, key, now.minus(Duration.ofMinutes(1)))
        val lastDay = hits.hitsSince(MAIL_SCOPE, key, now.minus(Duration.ofDays(1)))
        if (lastMinute >= 1 || lastDay >= MAX_MAILS_PER_DAY) {
            log.info("firm join mail limited {}", account.id)
            return
        }
        hits.recordHit(MAIL_SCOPE, key, now)
        joinMail.requestJoin(account.id, account.email, slug)
    }

    override fun verified(userId: UUID) {
        if (!on()) return
        val signup = origins.verifyWaiting(userId, clock.instant()) ?: return
        events.verified(signup)
        log.info("self sign-up verified signup={} firm={}", signup.signupId, signup.firmId)
    }

    private fun on(): Boolean = flags.enabled(FeatureFlags.SELF_SIGNUP)

    private companion object {
        const val MAIL_SCOPE = "firm_join_mail"
        const val MAX_MAILS_PER_DAY = 5
    }
}
