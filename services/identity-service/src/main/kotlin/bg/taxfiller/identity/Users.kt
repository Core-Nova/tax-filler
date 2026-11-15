package bg.taxfiller.identity

import bg.taxfiller.security.Role
import org.slf4j.LoggerFactory
import org.springframework.dao.DuplicateKeyException
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.mail.SimpleMailMessage
import org.springframework.mail.javamail.JavaMailSender
import org.springframework.security.crypto.password.PasswordEncoder
import org.springframework.stereotype.Component
import org.springframework.stereotype.Repository
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.security.MessageDigest
import java.security.SecureRandom
import java.time.Duration
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.Base64
import java.util.UUID

data class UserRecord(
    val id: UUID,
    val email: String,
    val emailVerified: Boolean,
    val passwordHash: String,
    val status: String,
    val failedLogins: Int,
    val lockedUntil: Instant?,
)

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

    fun grantRole(
        id: UUID,
        role: Role,
    ) {
        jdbc
            .sql("insert into role_assignment (user_id, role) values (?, ?) on conflict do nothing")
            .params(id, role.name)
            .update()
    }

    fun markVerified(id: UUID) {
        jdbc.sql("update app_user set email_verified = true, updated_at = now() where id = ?").param(id).update()
    }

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

    fun saveToken(
        tokenHash: String,
        userId: UUID,
        purpose: String,
        expiresAt: Instant,
    ) {
        jdbc
            .sql("insert into one_time_token (token_hash, user_id, purpose, expires_at) values (?, ?, ?, ?)")
            .params(tokenHash, userId, purpose, OffsetDateTime.ofInstant(expiresAt, ZoneOffset.UTC))
            .update()
    }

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

/** Sends account emails. An interface so tests can capture messages instead of sending them. */
interface Mailer {
    fun sendVerification(
        email: String,
        link: String,
    )
}

@Component
class SmtpMailer(
    private val sender: JavaMailSender,
    private val props: IdentityProperties,
) : Mailer {
    override fun sendVerification(
        email: String,
        link: String,
    ) {
        val message =
            SimpleMailMessage().apply {
                from = props.mailFrom
                setTo(email)
                subject = "Потвърди имейла си / Confirm your email"
                text =
                    """
                    Здравей,

                    Отвори тази връзка, за да потвърдиш имейла си. Тя важи 24 часа.
                    Open this link to confirm your email. It is valid for 24 hours.

                    $link

                    Ако не си създавал профил, не прави нищо.
                    If you did not create an account, do nothing.
                    """.trimIndent()
            }
        sender.send(message)
    }
}

class WeakPasswordException : RuntimeException("weak password")

@Service
class UserService(
    private val users: UserRepository,
    private val encoder: PasswordEncoder,
    private val mailer: Mailer,
    private val props: IdentityProperties,
) {
    private val log = LoggerFactory.getLogger(UserService::class.java)
    private val random = SecureRandom()

    /**
     * Creates an account and sends the verification link. Returns nothing on purpose: the caller
     * answers the same way whether the address was new or already registered, so the endpoint
     * cannot be used to find out who has an account.
     */
    @Transactional
    fun register(
        rawEmail: String,
        password: String,
    ) {
        val email = rawEmail.trim().lowercase()
        if (!isAcceptablePassword(password, email)) throw WeakPasswordException()
        val existing = users.findByEmail(email)
        if (existing != null) {
            // an unverified account gets a fresh link; a verified one gets nothing
            if (!existing.emailVerified) sendVerification(existing.id, existing.email)
            return
        }
        val id = UUID.randomUUID()
        try {
            users.insert(id, email, encoder.encode(password))
        } catch (_: DuplicateKeyException) {
            return // lost a race with the same address: same silent outcome
        }
        sendVerification(id, email)
        log.info("account created {}", id)
    }

    @Transactional
    fun verifyEmail(token: String): Boolean {
        val userId = users.consumeToken(sha256(token), PURPOSE_VERIFY) ?: return false
        users.markVerified(userId)
        return true
    }

    private fun sendVerification(
        userId: UUID,
        email: String,
    ) {
        val token = newToken()
        users.saveToken(sha256(token), userId, PURPOSE_VERIFY, Instant.now().plus(Duration.ofHours(24)))
        mailer.sendVerification(email, "${props.publicBaseUrl}/verify-email?token=$token")
    }

    private fun newToken(): String {
        val bytes = ByteArray(32)
        random.nextBytes(bytes)
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes)
    }

    companion object {
        const val PURPOSE_VERIFY = "verify_email"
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

        fun sha256(value: String): String =
            MessageDigest.getInstance("SHA-256").digest(value.toByteArray()).joinToString("") { "%02x".format(it) }
    }
}
