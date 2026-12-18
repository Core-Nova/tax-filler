package bg.taxfiller.work

import bg.taxfiller.security.TestTokens
import bg.taxfiller.security.TokenVerifier
import bg.taxfiller.work.model.DeadlineSource
import bg.taxfiller.work.model.RuleDeadline
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Primary
import org.springframework.test.context.DynamicPropertyRegistry
import java.sql.DriverManager
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CopyOnWriteArrayList

/**
 * Tests run against the PostgreSQL started by `pnpm infra:up` (database `work`, created on an older volume by
 * `pnpm vm vm-service-db.sh work`), each JVM in its own throwaway schema. Testcontainers is not used: this
 * machine has no Docker engine on the Windows side.
 */
object TestDatabase {
    private const val BASE = "jdbc:postgresql://localhost:5432/work"
    private const val USER = "work_svc"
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

/** The test application: NATS consumers and the relay off (tests drive them), the service's flag on. */
const val CONSUMERS_OFF = "taxfiller.work.consumers-enabled=false"
const val RELAY_OFF = "taxfiller.work.outbox.relay-enabled=false"
const val WORK_ON = "taxfiller.work.flags.enabled=firm.work"

/** `firm.work`, deadline generation and recurring work from rule packs on (both read [FakeDeadlineSource]). */
const val WORK_AND_DEADLINES_ON =
    "taxfiller.work.flags.enabled=firm.work,firm.deadline_generation,firm.templates,firm.absence_cover,firm.penalty_risk," +
        "firm.reports,firm.recurring_work"
const val SWEEP_OFF = "taxfiller.work.automations.sweep-enabled=false"

/** Stands in for tax-engine's rule packs: the deadlines a test sets for a year (none by default). */
class FakeDeadlineSource : DeadlineSource {
    val byYear = ConcurrentHashMap<Int, List<RuleDeadline>>()
    val tokens = CopyOnWriteArrayList<String?>()

    override fun deadlines(
        year: Int,
        bearerToken: String?,
    ): List<RuleDeadline> {
        tokens += bearerToken
        return byYear[year].orEmpty()
    }
}

@TestConfiguration
class TestBeans {
    @Bean
    fun testTokens() = TestTokens()

    @Bean
    fun tokenVerifier(tokens: TestTokens): TokenVerifier = tokens.verifier()

    @Bean
    @Primary
    fun fakeDeadlineSource(): FakeDeadlineSource = FakeDeadlineSource()
}

/** Synthetic ids only: a random UUID, never a real identifier. */
fun someone(): String = UUID.randomUUID().toString()
