package bg.taxfiller.identity

import bg.taxfiller.identity.event.UserEventRecorder
import bg.taxfiller.identity.model.ConsentChannel
import bg.taxfiller.identity.model.OneTimeTokens
import bg.taxfiller.identity.model.SignUpConsentRecorder
import bg.taxfiller.identity.repository.JdbcTaxpayerRepository
import bg.taxfiller.security.Role
import org.slf4j.LoggerFactory
import org.springframework.dao.DuplicateKeyException
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.security.crypto.password.PasswordEncoder
import org.springframework.stereotype.Repository
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

/** When a one-time link was issued and when it stops working. */
data class TokenTimes(
    val createdAt: Instant,
    val expiresAt: Instant,
)

/** The password hash of an account without a password (made through Google): not an Argon2 hash, so nothing matches it. */
const val NO_PASSWORD = "!"

data class UserRecord(
    val id: UUID,
    val email: String,
    val emailVerified: Boolean,
    val passwordHash: String,
    val status: String,
    val failedLogins: Int,
    val lockedUntil: Instant?,
) {
    /** False for an account made through Google that never set a password, and for a deleted account. */
    val hasPassword: Boolean get() = passwordHash.startsWith("\$argon2")

    /** Locked by an admin, or for a while after failed sign-ins. */
    fun isLocked(now: Instant): Boolean = status == "locked" || (lockedUntil?.isAfter(now) ?: false)
}

@Repository
class UserRepository(
    private val jdbc: JdbcClient,
) {
    fun insert(
        id: UUID,
        email: String,
        passwordHash: String,
    ) {
        jdbc
            .sql("insert into app_user (id, email, password_hash) values (?, ?, ?)")
            .params(id, email, passwordHash)
            .update()
        jdbc.sql("insert into role_assignment (user_id, role) values (?, ?)").params(id, Role.TAX_USER.name).update()
        jdbc.sql(JdbcTaxpayerRepository.INSERT_SELF_SQL).params(id, id).update()
    }

    /**
     * An account made through an outside sign-in (GS05): the address counts as verified (the provider verified it) and
     * there is no password ([NO_PASSWORD] never matches). False when the address is taken, also by a concurrent insert.
     */
    fun insertWithoutPassword(
        id: UUID,
        email: String,
    ): Boolean {
        val created =
            jdbc
                .sql("insert into app_user (id, email, email_verified, password_hash) values (?, ?, true, ?) on conflict do nothing")
                .params(id, email, NO_PASSWORD)
                .update() == 1
        if (created) {
            jdbc.sql("insert into role_assignment (user_id, role) values (?, ?)").params(id, Role.TAX_USER.name).update()
            jdbc.sql(JdbcTaxpayerRepository.INSERT_SELF_SQL).params(id, id).update()
        }
        return created
    }

    fun findByEmail(email: String): UserRecord? =
        jdbc
            .sql("select * from app_user where lower(email) = lower(?) and status <> 'deleted'")
            .param(email)
            .query(::map)
            .optional()
            .orElse(null)

    fun findById(id: UUID): UserRecord? =
        jdbc
            .sql("select * from app_user where id = ? and status <> 'deleted'")
            .param(id)
            .query(::map)
            .optional()
            .orElse(null)

    fun roles(id: UUID): Set<Role> =
        jdbc
            .sql("select role from role_assignment where user_id = ?")
            .param(id)
            .query(String::class.java)
            .list()
            .map { Role.valueOf(it) }
            .toSet()

    /** The account tier code (AC02, V19): `personal` or `accountant`; null for an unknown account. */
    fun tier(id: UUID): String? =
        jdbc
            .sql("select tier from app_user where id = ?")
            .param(id)
            .query(String::class.java)
            .optional()
            .orElse(null)

    fun grantRole(
        id: UUID,
        role: Role,
    ) {
        jdbc
            .sql("insert into role_assignment (user_id, role) values (?, ?) on conflict do nothing")
            .params(id, role.name)
            .update()
    }

    /** True when this call verified the address, false when it already was. */
    fun markVerified(id: UUID): Boolean =
        jdbc
            .sql("update app_user set email_verified = true, updated_at = now() where id = ? and not email_verified")
            .param(id)
            .update() == 1

    fun recordFailedLogin(
        id: UUID,
        lockAfter: Int,
        lockFor: Duration,
    ) {
        jdbc
            .sql(
                """
                update app_user
                   set failed_logins = failed_logins + 1,
                       locked_until = case when failed_logins + 1 >= ? then now() + (? * interval '1 second') else locked_until end,
                       updated_at = now()
                 where id = ?
                """.trimIndent(),
            ).params(lockAfter, lockFor.seconds, id)
            .update()
    }

    fun resetFailedLogins(id: UUID) {
        jdbc.sql("update app_user set failed_logins = 0, locked_until = null where id = ? and failed_logins <> 0").param(id).update()
    }

    /** Replaces the password hash; used by the password reset. */
    fun updatePasswordHash(
        id: UUID,
        passwordHash: String,
    ) {
        jdbc.sql("update app_user set password_hash = ?, updated_at = now() where id = ?").params(passwordHash, id).update()
    }

    /**
     * Gives the account a new address, verified (the link to it was opened, G17a). Throws [DuplicateKeyException] when
     * another account has the address meanwhile; false when the account is gone.
     */
    fun changeEmail(
        id: UUID,
        email: String,
    ): Boolean =
        jdbc
            .sql("update app_user set email = ?, email_verified = true, updated_at = now() where id = ? and status <> 'deleted'")
            .params(email, id)
            .update() == 1

    fun saveToken(
        tokenHash: String,
        userId: UUID,
        purpose: String,
        times: TokenTimes,
    ) {
        jdbc
            .sql("insert into one_time_token (token_hash, user_id, purpose, expires_at, created_at) values (?, ?, ?, ?, ?)")
            .params(
                tokenHash,
                userId,
                purpose,
                OffsetDateTime.ofInstant(times.expiresAt, ZoneOffset.UTC),
                OffsetDateTime.ofInstant(times.createdAt, ZoneOffset.UTC),
            ).update()
    }

    /** How many links of this purpose were issued to the account since [since]; used for the resend limits. */
    fun tokensIssuedSince(
        userId: UUID,
        purpose: String,
        since: Instant,
    ): Int =
        jdbc
            .sql("select count(*) from one_time_token where user_id = ? and purpose = ? and created_at > ?")
            .params(userId, purpose, OffsetDateTime.ofInstant(since, ZoneOffset.UTC))
            .query(Int::class.java)
            .single()

    /** The owner of an open token (unused, not expired), without using it; null otherwise. */
    fun openTokenOwner(
        tokenHash: String,
        purpose: String,
    ): UUID? =
        jdbc
            .sql("select user_id from one_time_token where token_hash = ? and purpose = ? and used_at is null and expires_at > now()")
            .params(tokenHash, purpose)
            .query(UUID::class.java)
            .optional()
            .orElse(null)

    /** Marks the token used and returns its owner, or null if it is unknown, expired or already used. */
    fun consumeToken(
        tokenHash: String,
        purpose: String,
    ): UUID? =
        jdbc
            .sql(
                """
                update one_time_token set used_at = now()
                 where token_hash = ? and purpose = ? and used_at is null and expires_at > now()
                returning user_id
                """.trimIndent(),
            ).params(tokenHash, purpose)
            .query(UUID::class.java)
            .optional()
            .orElse(null)

    private fun map(
        rs: java.sql.ResultSet,
        @Suppress("UNUSED_PARAMETER") row: Int,
    ) = UserRecord(
        id = rs.getObject("id", UUID::class.java),
        email = rs.getString("email"),
        emailVerified = rs.getBoolean("email_verified"),
        passwordHash = rs.getString("password_hash"),
        status = rs.getString("status"),
        failedLogins = rs.getInt("failed_logins"),
        lockedUntil = rs.getTimestamp("locked_until")?.toInstant(),
    )
}

class WeakPasswordException : RuntimeException("weak password")

@Service
class UserService(
    private val users: UserRepository,
    private val encoder: PasswordEncoder,
    private val notifier: VerificationNotifier,
    private val events: UserEventRecorder,
    private val props: IdentityProperties,
    private val clock: Clock,
    private val consents: SignUpConsentRecorder,
) {
    private val log = LoggerFactory.getLogger(UserService::class.java)

    /**
     * Creates an account and sends the verification link. Returns nothing on purpose: the caller
     * answers the same way whether the address was new or already registered, so the endpoint
     * cannot be used to find out who has an account. [acceptedOn]: the channel the terms and the privacy notice were
     * accepted on (D15); null from an older client that does not ask, whose account is then asked after sign-in.
     */
    @Transactional
    fun register(
        rawEmail: String,
        password: String,
        acceptedOn: ConsentChannel? = null,
    ) {
        val email = rawEmail.trim().lowercase()
        if (!isAcceptablePassword(password, email)) throw WeakPasswordException()
        val existing = users.findByEmail(email)
        if (existing != null) {
            // an unverified account gets a fresh link, within the resend limits; a verified one gets nothing
            if (!existing.emailVerified) resendVerification(existing.id, existing.email)
            return
        }
        val id = UUID.randomUUID()
        try {
            users.insert(id, email, encoder.encode(password))
        } catch (_: DuplicateKeyException) {
            return // lost a race with the same address: same silent outcome
        }
        if (acceptedOn != null) consents.acceptAtSignUp(id, acceptedOn)
        sendVerification(id, email, REASON_REGISTERED)
        events.userRegistered(id)
        log.info("account created {}", id)
    }

    @Transactional
    fun verifyEmail(token: String): Boolean {
        val userId = users.consumeToken(sha256(token), PURPOSE_VERIFY) ?: return false
        if (users.markVerified(userId)) events.userVerified(userId)
        return true
    }

    /** At most one link a minute and [MAX_LINKS_PER_DAY] a day per account; over the limit nothing is sent and nothing is said. */
    fun resendVerification(
        userId: UUID,
        email: String,
    ) {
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
        notifier.requestVerification(userId, email, "${props.publicBaseUrl}/verify-email?token=$token", reason)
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
