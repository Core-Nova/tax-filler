package bg.taxfiller.work

import bg.taxfiller.security.TestTokens
import bg.taxfiller.security.TokenVerifier
import bg.taxfiller.work.model.DeadlineSource
import bg.taxfiller.work.model.RequiredDocumentsSource
import bg.taxfiller.work.model.RequiredDocumentsUnavailableException
import bg.taxfiller.work.model.RequiredLine
import bg.taxfiller.work.model.RuleDeadline
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Primary
import org.springframework.test.context.DynamicPropertyRegistry
import java.sql.DriverManager
import java.time.Clock
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.atomic.AtomicLong
import java.util.concurrent.atomic.AtomicReference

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
        "firm.reports,firm.recurring_work,firm.service_catalogue,firm.registrations,firm.deadline_reminders"
const val SWEEP_OFF = "taxfiller.work.automations.sweep-enabled=false"

/** Stands in for tax-engine's rule packs: the deadlines a test sets for a year (none by default). */
class FakeDeadlineSource : DeadlineSource {
    val byYear = ConcurrentHashMap<Int, List<RuleDeadline>>()
    val tokens = CopyOnWriteArrayList<String?>()

    /** What happens elsewhere while a caller waits for this answer; run once, at the next read. */
    val meanwhile = AtomicReference<() -> Unit>()

    override fun deadlines(
        year: Int,
        bearerToken: String?,
    ): List<RuleDeadline> {
        tokens += bearerToken
        meanwhile.getAndSet(null)?.invoke()
        return byYear[year].orEmpty()
    }
}

/**
 * Stands in for filing-service's required documents of a case (AF58): what a test sets per case (none by default);
 * [down] makes every read fail as an outage would.
 */
class FakeRequiredDocuments : RequiredDocumentsSource {
    val byCase = ConcurrentHashMap<UUID, List<RequiredLine>>()

    @Volatile var down = false

    override fun required(caseId: UUID): List<RequiredLine> {
        if (down) throw RequiredDocumentsUnavailableException("test_down")
        return byCase[caseId].orEmpty()
    }
}

/** The time every test lives in: a fixed mid-day in June, the same result at any hour and on any date. */
val TEST_NOW: Instant = Instant.parse("2026-06-15T09:00:00Z")
val FIXED_CLOCK: Clock = Clock.fixed(TEST_NOW, ZoneOffset.UTC)

/** The service's clock in tests: starts at [TEST_NOW] and moves on a millisecond at each reading, so records made one after the other differ in time. */
class TickingClock(
    start: Instant,
) : Clock() {
    private val ticks = AtomicLong()
    private val first = start

    override fun getZone(): ZoneId = ZoneOffset.UTC

    override fun withZone(zone: ZoneId): Clock = this

    override fun instant(): Instant = first.plusMillis(ticks.getAndIncrement())
}

@TestConfiguration
class TestBeans {
    @Bean
    @Primary
    fun testClock(): Clock = TickingClock(TEST_NOW)

    @Bean
    fun testTokens() = TestTokens()

    @Bean
    fun tokenVerifier(tokens: TestTokens): TokenVerifier = tokens.verifier()

    @Bean
    @Primary
    fun fakeDeadlineSource(): FakeDeadlineSource = FakeDeadlineSource()

    @Bean
    @Primary
    fun fakeRequiredDocuments(): FakeRequiredDocuments = FakeRequiredDocuments()
}

/** Synthetic ids only: a random UUID, never a real identifier. */
fun someone(): String = UUID.randomUUID().toString()
