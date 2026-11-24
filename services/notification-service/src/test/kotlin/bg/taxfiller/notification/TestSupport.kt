package bg.taxfiller.notification

import bg.taxfiller.notification.client.DeliveryEventPublisher
import bg.taxfiller.notification.client.EmailSender
import bg.taxfiller.notification.mapper.TemplateYamlMapper
import bg.taxfiller.notification.model.OutgoingEmail
import bg.taxfiller.notification.repository.ClasspathTemplateRepository
import bg.taxfiller.notification.service.ParamValidator
import bg.taxfiller.notification.service.TemplateRenderer
import bg.taxfiller.security.TestTokens
import bg.taxfiller.security.TokenVerifier
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Primary
import org.springframework.core.io.support.PathMatchingResourcePatternResolver
import java.sql.DriverManager
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.atomic.AtomicInteger

/**
 * Tests run against the PostgreSQL started by `pnpm infra:up`, each JVM in its own throwaway
 * schema. Testcontainers is not used: this machine has no Docker engine on the Windows side.
 */
object TestDatabase {
    private const val BASE = "jdbc:postgresql://localhost:5432/notification"
    private const val USER = "notification_svc"
    private const val PASSWORD = "dev-service"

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
}

/** Templates, renderer and validator built the way the application builds them. */
object RealTemplates {
    val repository = ClasspathTemplateRepository(PathMatchingResourcePatternResolver(), TemplateYamlMapper())
    val renderer = TemplateRenderer(repository.layout())
    val validator = ParamValidator(setOf("localhost", "taxfiller.localhost", "app.taxfiller.localhost"))
}

/** Records what would have been sent; can be told to fail the next sends. */
class CapturingEmailSender : EmailSender {
    val sent = CopyOnWriteArrayList<OutgoingEmail>()
    val failuresLeft = AtomicInteger(0)

    override fun send(email: OutgoingEmail): String {
        if (failuresLeft.getAndUpdate { if (it > 0) it - 1 else 0 } > 0) error("provider down")
        sent.add(email)
        return "captured-${sent.size}"
    }

    fun to(address: String): List<OutgoingEmail> = sent.filter { it.to == address }
}

/** Records the delivery events as (subject, template). */
class CapturingDeliveryEvents : DeliveryEventPublisher {
    val events = CopyOnWriteArrayList<Pair<String, String>>()

    override fun sent(template: String) {
        events.add("notify.email.sent" to template)
    }

    override fun failed(template: String) {
        events.add("notify.email.failed" to template)
    }
}

@TestConfiguration
class TestBeans {
    @Bean
    @Primary
    fun capturingDeliveryEvents(): CapturingDeliveryEvents = CapturingDeliveryEvents()

    @Bean
    @Primary
    fun capturingEmailSender(): CapturingEmailSender = CapturingEmailSender()

    /** Tokens signed with a key the test owns; the service verifies them like the identity service's. */
    @Bean
    fun testTokens(): TestTokens = TestTokens()

    @Bean
    fun tokenVerifier(tokens: TestTokens): TokenVerifier = tokens.verifier()
}
