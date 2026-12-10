package bg.taxfiller.compliance

import bg.taxfiller.security.TestTokens
import bg.taxfiller.security.TokenVerifier
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.test.context.DynamicPropertyRegistry
import java.sql.DriverManager
import java.util.UUID

/**
 * Tests run against the PostgreSQL started by `pnpm infra:up` (database `compliance`, created on an older volume by
 * `pnpm vm vm-service-db.sh compliance`), each JVM in its own throwaway schema. Testcontainers is not used: this
 * machine has no Docker engine on the Windows side.
 */
object TestDatabase {
    private const val BASE = "jdbc:postgresql://localhost:5432/compliance"
    private const val USER = "compliance_svc"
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

/** The test application: NATS consumers, the relay and the sweeps off (tests drive them), the service's flag on. */
const val CONSUMERS_OFF = "taxfiller.compliance.consumers-enabled=false"
const val RELAY_OFF = "taxfiller.compliance.outbox.relay-enabled=false"
const val SWEEP_OFF = "taxfiller.compliance.sweep.enabled=false"
const val COMPLIANCE_ON = "taxfiller.compliance.flags.enabled=firm.compliance"

@TestConfiguration
class TestBeans {
    @Bean
    fun testTokens() = TestTokens()

    @Bean
    fun tokenVerifier(tokens: TestTokens): TokenVerifier = tokens.verifier()
}

/** Synthetic ids only: a random UUID, never a real identifier. */
fun someone(): String = UUID.randomUUID().toString()
