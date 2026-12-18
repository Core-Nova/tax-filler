package bg.taxfiller.admin

import bg.taxfiller.admin.service.FlagChangePublisher
import bg.taxfiller.messaging.FlagsChanged
import bg.taxfiller.security.TestTokens
import bg.taxfiller.security.TokenVerifier
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Primary
import org.springframework.test.context.DynamicPropertyRegistry
import java.sql.DriverManager
import java.util.concurrent.CopyOnWriteArrayList

/**
 * Tests run against the PostgreSQL started by `pnpm infra:up`, each JVM in its own throwaway
 * schema. Testcontainers is not used: this machine has no Docker engine on the Windows side.
 */
object TestDatabase {
    private const val BASE = "jdbc:postgresql://localhost:5432/admin"
    private const val USER = "admin_svc"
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

fun databaseProperties(registry: DynamicPropertyRegistry) {
    registry.add("spring.datasource.url") { TestDatabase.url }
    registry.add("spring.flyway.default-schema") { TestDatabase.schema }
}

/** Remembers what would have been published. */
class CapturingPublisher : FlagChangePublisher {
    val events = CopyOnWriteArrayList<FlagsChanged>()

    override fun publish(event: FlagsChanged) {
        events.add(event)
    }
}

@TestConfiguration
class TestBeans {
    @Bean
    fun testTokens() = TestTokens()

    @Bean
    fun tokenVerifier(tokens: TestTokens): TokenVerifier = tokens.verifier(ADMIN_AUDIENCE)

    @Bean
    @Primary
    fun capturingPublisher(): FlagChangePublisher = CapturingPublisher()
}

/** admin-service's own audience: the `aud` of a machine token fetched for it (P06). */
const val ADMIN_AUDIENCE = "admin-service"
