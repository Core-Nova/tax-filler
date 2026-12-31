package bg.taxfiller.identity.service

import bg.taxfiller.identity.config.IdentityProperties
import bg.taxfiller.identity.event.UserEventRecorder
import bg.taxfiller.identity.model.AccountTier
import bg.taxfiller.identity.model.ConsentChannel
import bg.taxfiller.identity.model.OneTimeTokens
import bg.taxfiller.identity.model.SignupOrigin
import bg.taxfiller.identity.model.TokenTimes
import bg.taxfiller.identity.model.UserProfile
import bg.taxfiller.identity.repository.UserRepository
import org.slf4j.LoggerFactory
import org.springframework.dao.DuplicateKeyException
import org.springframework.security.crypto.password.PasswordEncoder
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.time.Duration
import java.util.UUID

class WeakPasswordException : RuntimeException("weak password")

@Service
class UserService(
    private val users: UserRepository,
    private val encoder: PasswordEncoder,
    private val notifier: VerificationNotifier,
    private val events: UserEventRecorder,
    private val props: IdentityProperties,
    private val clock: Clock,
    private val steps: SignUpSteps,
) {
    private val consents = steps.consents

    private val log = LoggerFactory.getLogger(UserService::class.java)

    /**
     * Creates an account and sends the verification link. Returns nothing on purpose: the caller
     * answers the same way whether the address was new or already registered, so the endpoint
     * cannot be used to find out who has an account. [acceptedOn]: the channel the terms and the privacy notice were
     * accepted on (D15); null from an older client that does not ask, whose account is then asked after sign-in.
     * [origin] (AF56): the firm's public page the sign-up came from, kept until the address is verified; for a verified
     * account the person is mailed to sign in and join instead, and the account is not changed. A known address pays one
     * password hash too, so the answer takes about as long whether the address is known or not. With
     * `portal.self_signup` on, sign-ups are limited per address and per [clientIp]; over a limit nothing is made or sent.
     */
    @Transactional
    fun register(
        rawEmail: String,
        password: String,
        acceptedOn: ConsentChannel? = null,
        origin: SignupOrigin? = null,
        clientIp: String? = null,
    ) {
        val email = rawEmail.trim().lowercase()
        if (!isAcceptablePassword(password, email)) throw WeakPasswordException()
        if (!steps.limiter.tryAcquire(email, clientIp)) return
        val existing = users.findByEmailForUpdate(email)
        if (existing != null) {
            if (origin != null) encoder.encode(password)
            // an unverified account gets a fresh link, within the resend limits; a verified one gets nothing (AF56: the
            // join mail when the sign-up came from a firm's page)
            if (!existing.emailVerified) {
                origin?.let { steps.origins.keepWaiting(existing.id, it) }
                resendVerification(existing.id, existing.email)
            } else {
                origin?.let { steps.origins.toldToJoin(existing, it) }
            }
            return
        }
        val id = UUID.randomUUID()
        try {
            users.insert(id, email, encoder.encode(password))
        } catch (_: DuplicateKeyException) {
            return // lost a race with the same address: same silent outcome
        }
        if (acceptedOn != null) consents.acceptAtSignUp(id, acceptedOn)
        origin?.let { steps.origins.keepWaiting(id, it) }
        sendVerification(id, email, REASON_REGISTERED)
        events.userRegistered(id)
        log.info("account created {}", id)
    }

    @Transactional
    fun verifyEmail(token: String): Boolean {
        val userId = users.consumeToken(sha256(token), PURPOSE_VERIFY) ?: return false
        if (users.markVerified(userId)) events.userVerified(userId)
        if (users.findById(userId) == null) return false
        // AF56: a sign-up from a firm's page is announced (ids only) in the same transaction
        steps.origins.verified(userId)
        return true
    }

    /** The signed-in account for `GET /v1/users/me`: the account, its roles and its tier; null for an unknown or deleted one. */
    fun profile(id: UUID): UserProfile? {
        val user = users.findById(id) ?: return null
        return UserProfile(user, users.roles(id), AccountTier.of(users.tier(id)))
    }

    /**
     * At most one link a minute and [MAX_LINKS_PER_DAY] a day per account; over the limit nothing is sent and nothing is said.
     * V49: the account is locked first, so its deletion as never confirmed cannot come between, and a link sent keeps it
     * while the link can be used.
     */
    @Transactional
    fun resendVerification(
        userId: UUID,
        email: String,
    ) {
        if (!users.lockUnconfirmed(userId)) return
        val now = clock.instant()
        val lastMinute = users.tokensIssuedSince(userId, PURPOSE_VERIFY, now.minus(Duration.ofMinutes(1)))
        val lastDay = users.tokensIssuedSince(userId, PURPOSE_VERIFY, now.minus(Duration.ofDays(1)))
        if (lastMinute >= 1 || lastDay >= MAX_LINKS_PER_DAY) {
            log.info("verification resend limited {}", userId)
            return
        }
        sendVerification(userId, email, REASON_RESENT)
    }

    private fun sendVerification(
        userId: UUID,
        email: String,
        reason: String,
    ) {
        val token = OneTimeTokens.generate()
        val now = clock.instant()
        users.saveToken(sha256(token), userId, PURPOSE_VERIFY, TokenTimes(now, now.plus(Duration.ofHours(24))))
        // V15: the versions this account accepted (at sign-up, or later); none on record leaves the line out
        val link = "${props.publicBaseUrl}/verify-email?token=$token"
        notifier.requestVerification(userId, email, link, reason, consents.acceptedVersions(userId))
    }

    companion object {
        const val PURPOSE_VERIFY = "verify_email"
        const val MAX_LINKS_PER_DAY = 5
        const val REASON_REGISTERED = "user.registered"
        const val REASON_RESENT = "verification.resent"
        const val MIN_PASSWORD_LENGTH = 10
        const val MAX_PASSWORD_LENGTH = 128
        private val COMMON = setOf("password", "parola", "12345678", "qwerty", "taxfiller")

        /** Length over composition rules; refuses the address itself and a few obvious choices. */
        fun isAcceptablePassword(
            password: String,
            email: String,
        ): Boolean {
            if (password.length !in MIN_PASSWORD_LENGTH..MAX_PASSWORD_LENGTH) return false
            val lower = password.lowercase()
            if (lower == email || lower == email.substringBefore('@')) return false
            if (COMMON.any { lower.startsWith(it) && lower.length < it.length + 4 }) return false
            if (password.toSet().size < 5) return false
            return true
        }

        fun sha256(value: String): String = OneTimeTokens.hash(value)
    }
}
