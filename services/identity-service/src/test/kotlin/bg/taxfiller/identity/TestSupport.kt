package bg.taxfiller.identity

import org.springframework.beans.factory.config.BeanPostProcessor
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Import
import org.springframework.context.annotation.Primary
import org.springframework.security.crypto.password.PasswordEncoder
import java.sql.DriverManager
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import java.util.UUID
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.atomic.AtomicInteger

/**
 * Tests run against the PostgreSQL started by `pnpm infra:up`, each JVM in its own throwaway
 * schema. Testcontainers is not used: this machine has no Docker engine on the Windows side.
 */
object TestDatabase {
    private const val BASE = "jdbc:postgresql://localhost:5432/identity"
    const val USER = "identity_svc"
    const val PASSWORD = "dev-service"

    val schema: String = "test_" + System.nanoTime().toString(36)

    val url: String by lazy {
        DriverManager.getConnection(BASE, USER, PASSWORD).use { c ->
            c.createStatement().use { it.execute("create schema \"$schema\"") }
        }
        Runtime.getRuntime().addShutdownHook(
            Thread {
                runCatching {
                    DriverManager.getConnection(BASE, USER, PASSWORD).use { c ->
                        c.createStatement().use { it.execute("drop schema if exists \"$schema\" cascade") }
                    }
                }
            },
        )
        "$BASE?currentSchema=$schema"
    }

    /** One more throwaway schema (for a migration test that starts from an older version); dropped with the JVM. */
    fun extraSchema(): Pair<String, String> {
        val name = "${schema}_${System.nanoTime().toString(36)}"
        DriverManager.getConnection(BASE, USER, PASSWORD).use { c -> c.createStatement().use { it.execute("create schema \"$name\"") } }
        Runtime.getRuntime().addShutdownHook(
            Thread {
                runCatching {
                    DriverManager.getConnection(BASE, USER, PASSWORD).use { c ->
                        c.createStatement().use { it.execute("drop schema if exists \"$name\" cascade") }
                    }
                }
            },
        )
        return name to "$BASE?currentSchema=$name"
    }
}

/** Captures the verification emails identity-service would have asked notification-service to send. */
class CapturingNotifier : VerificationNotifier {
    data class Sent(
        val userId: UUID,
        val email: String,
        val link: String,
        val reason: String,
    )

    val sent = CopyOnWriteArrayList<Sent>()

    override fun requestVerification(
        userId: UUID,
        email: String,
        link: String,
        reason: String,
    ) {
        sent.add(Sent(userId, email, link, reason))
    }

    fun tokenFor(email: String): String =
        sent
            .last { it.email == email }
            .link
            .substringAfter("token=")
}

/** Captures the password-reset emails identity-service would have asked notification-service to send. */
class CapturingResetNotifier : PasswordResetNotifier {
    data class Sent(
        val userId: UUID,
        val email: String,
        val link: String,
    )

    val sent = CopyOnWriteArrayList<Sent>()

    override fun requestReset(
        userId: UUID,
        email: String,
        link: String,
    ) {
        sent.add(Sent(userId, email, link))
    }

    fun sentTo(email: String): List<Sent> = sent.filter { it.email == email }

    fun tokenFor(email: String): String =
        sentTo(email)
            .last()
            .link
            .substringAfter("token=")
}

/** Captures the delegation invitation emails identity-service would have asked notification-service to send. */
class CapturingInvitationNotifier : DelegationInvitationNotifier {
    data class Sent(
        val clientUserId: UUID,
        val email: String,
        val link: String,
        val lastDay: java.time.LocalDate,
    )

    val sent = CopyOnWriteArrayList<Sent>()

    override fun requestInvitation(
        clientUserId: UUID,
        email: String,
        link: String,
        lastDay: java.time.LocalDate,
    ) {
        sent.add(Sent(clientUserId, email, link, lastDay))
    }

    fun codeFor(email: String): String =
        sent
            .last { it.email == email }
            .link
            .substringAfter("code=")
}

/** Captures the firm invitation emails (AX04) identity-service would have asked notification-service to send. */
class CapturingFirmInvitationNotifier : FirmInvitationNotifier {
    data class Sent(
        val inviterUserId: UUID,
        val email: String,
        val link: String,
        val lastDay: java.time.LocalDate,
    )

    val sent = CopyOnWriteArrayList<Sent>()

    override fun requestInvitation(
        inviterUserId: UUID,
        email: String,
        link: String,
        lastDay: java.time.LocalDate,
    ) {
        sent.add(Sent(inviterUserId, email, link, lastDay))
    }

    fun codeFor(email: String): String =
        sent
            .last { it.email == email }
            .link
            .substringAfter("code=")
}

/** Captures the portal invitation emails identity-service would have asked notification-service to send. */
class CapturingPortalInvitationNotifier : PortalInvitationNotifier {
    val sent = CopyOnWriteArrayList<CapturingFirmInvitationNotifier.Sent>()

    override fun requestInvitation(
        inviterUserId: UUID,
        email: String,
        link: String,
        lastDay: java.time.LocalDate,
    ) {
        sent.add(CapturingFirmInvitationNotifier.Sent(inviterUserId, email, link, lastDay))
    }

    fun codeFor(email: String): String =
        sent
            .last { it.email == email }
            .link
            .substringAfter("code=")
}

/** Captures the approval links and codes (AC07) identity-service would have asked notification-service to send. */
class CapturingApprovalLinkNotifier : ApprovalLinkNotifier {
    data class Sent(
        val taxpayerId: UUID,
        val email: String,
        val link: String?,
        val code: String?,
    )

    val sent = CopyOnWriteArrayList<Sent>()

    override fun requestLink(
        taxpayerId: UUID,
        email: String,
        link: String,
        lastDay: java.time.LocalDate,
    ) {
        sent.add(Sent(taxpayerId, email, link, null))
    }

    override fun requestCode(
        taxpayerId: UUID,
        email: String,
        code: String,
    ) {
        sent.add(Sent(taxpayerId, email, null, code))
    }

    fun tokenFor(taxpayerId: UUID): String = sent.last { it.taxpayerId == taxpayerId && it.link != null }.link!!.substringAfterLast('/')

    fun codeFor(taxpayerId: UUID): String = sent.last { it.taxpayerId == taxpayerId && it.code != null }.code!!
}

/** Captures the claim links to managed clients (AC06) identity-service would have asked notification-service to send. */
class CapturingClaimNotifier : ClientClaimNotifier {
    val sent = CopyOnWriteArrayList<CapturingFirmInvitationNotifier.Sent>()

    override fun requestClaim(
        inviterUserId: UUID,
        email: String,
        link: String,
        lastDay: java.time.LocalDate,
    ) {
        sent.add(CapturingFirmInvitationNotifier.Sent(inviterUserId, email, link, lastDay))
    }

    fun codeFor(email: String): String =
        sent
            .last { it.email == email }
            .link
            .substringAfter("code=")
}

/** Captures the break-glass notices (PV13) identity-service would have asked notification-service to send. */
class CapturingBreakGlassNotifier : bg.taxfiller.identity.service.BreakGlassNotifier {
    data class Sent(
        val userId: UUID,
        val email: String,
        val at: Instant,
    )

    val sent = CopyOnWriteArrayList<Sent>()

    override fun opened(
        userId: UUID,
        email: String,
        at: Instant,
    ) {
        sent.add(Sent(userId, email, at))
    }
}

/** Captures the account-security notices (U06, U07) identity-service would have asked notification-service to send. */
class CapturingSecurityNotifier : bg.taxfiller.identity.service.SecurityNotifier {
    data class Sent(
        val kind: String,
        val userId: UUID,
        val email: String,
        val at: Instant,
    )

    val sent = CopyOnWriteArrayList<Sent>()

    override fun passwordChanged(
        userId: UUID,
        email: String,
        at: Instant,
    ) {
        sent.add(Sent("password_changed", userId, email, at))
    }

    override fun newSignIn(
        userId: UUID,
        email: String,
        at: Instant,
    ) {
        sent.add(Sent("new_sign_in", userId, email, at))
    }

    override fun twoFactorChanged(
        userId: UUID,
        email: String,
        at: Instant,
    ) {
        sent.add(Sent("two_factor_changed", userId, email, at))
    }

    override fun signInMethodChanged(
        userId: UUID,
        email: String,
        at: Instant,
        linked: Boolean,
    ) {
        sent.add(Sent(if (linked) "sign_in_method_linked" else "sign_in_method_unlinked", userId, email, at))
    }

    fun of(
        userId: UUID,
        kind: String,
    ): List<Sent> = sent.filter { it.userId == userId && it.kind == kind }
}

/** A clock the tests move by hand, so the resend limits can be checked without waiting. */
class MutableClock(
    private var now: Instant = Instant.now(),
) : Clock() {
    override fun getZone(): ZoneId = ZoneOffset.UTC

    override fun withZone(zone: ZoneId): Clock = this

    override fun instant(): Instant = now

    fun advance(by: Duration) {
        now = now.plus(by)
    }

    /** Puts the clock back, for tests that move a clock shared with other tests. */
    fun set(instant: Instant) {
        now = instant
    }
}

/** The application's password encoder, counting its password checks (each one an Argon2 run): sign-in timing tests read it. */
class CountingPasswordEncoder(
    private val delegate: PasswordEncoder,
) : PasswordEncoder by delegate {
    val checks = AtomicInteger()

    override fun matches(
        rawPassword: CharSequence?,
        encodedPassword: String?,
    ): Boolean {
        checks.incrementAndGet()
        return delegate.matches(rawPassword, encodedPassword)
    }
}

/** Wraps the `passwordEncoder` bean in a [CountingPasswordEncoder]; imported, not a `@Bean` method, as post-processors should be. */
class CountingPasswordEncoderInstaller : BeanPostProcessor {
    override fun postProcessAfterInitialization(
        bean: Any,
        beanName: String,
    ): Any = if (beanName == "passwordEncoder" && bean is PasswordEncoder) CountingPasswordEncoder(bean) else bean
}

@TestConfiguration
@Import(CountingPasswordEncoderInstaller::class)
class TestBeans {
    @Bean
    @Primary
    fun capturingNotifier(): CapturingNotifier = CapturingNotifier()

    @Bean
    @Primary
    fun capturingResetNotifier(): CapturingResetNotifier = CapturingResetNotifier()

    @Bean
    @Primary
    fun capturingInvitationNotifier(): CapturingInvitationNotifier = CapturingInvitationNotifier()

    @Bean
    @Primary
    fun capturingFirmInvitationNotifier(): CapturingFirmInvitationNotifier = CapturingFirmInvitationNotifier()

    @Bean
    @Primary
    fun capturingPortalInvitationNotifier(): CapturingPortalInvitationNotifier = CapturingPortalInvitationNotifier()

    @Bean
    @Primary
    fun capturingClaimNotifier(): CapturingClaimNotifier = CapturingClaimNotifier()

    @Bean
    @Primary
    fun capturingApprovalLinkNotifier(): CapturingApprovalLinkNotifier = CapturingApprovalLinkNotifier()

    @Bean
    @Primary
    fun capturingBreakGlassNotifier(): CapturingBreakGlassNotifier = CapturingBreakGlassNotifier()

    @Bean
    @Primary
    fun capturingSecurityNotifier(): CapturingSecurityNotifier = CapturingSecurityNotifier()

    @Bean
    @Primary
    fun testClock(): MutableClock = MutableClock()
}
