package bg.taxfiller.insights

import bg.taxfiller.common.Money
import bg.taxfiller.insights.model.BillingTotals
import bg.taxfiller.insights.model.BillingUnavailableException
import bg.taxfiller.insights.model.InvoiceAmount
import bg.taxfiller.insights.model.TimeValueLine
import bg.taxfiller.insights.model.TimeValues
import bg.taxfiller.insights.model.TimeValuesUnavailableException
import bg.taxfiller.security.TestTokens
import bg.taxfiller.security.TokenVerifier
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Primary
import org.springframework.test.context.DynamicPropertyRegistry
import java.sql.DriverManager
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

/**
 * Tests run against the PostgreSQL started by `pnpm infra:up` (database `insights`, created on an older volume by
 * `pnpm vm vm-service-db.sh insights`), each JVM in its own throwaway schema. Testcontainers is not used: this
 * machine has no Docker engine on the Windows side.
 */
object TestDatabase {
    private const val BASE = "jdbc:postgresql://localhost:5432/insights"
    private const val USER = "insights_svc"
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
const val CONSUMERS_OFF = "taxfiller.insights.consumers-enabled=false"
const val RELAY_OFF = "taxfiller.insights.outbox.relay-enabled=false"
const val INSIGHTS_ON = "taxfiller.insights.flags.enabled=firm.insights"

/** Client feedback (AF43) on as well: the satisfaction reports. */
const val FEEDBACK_ON = "taxfiller.insights.flags.enabled=firm.insights,firm.feedback"

/**
 * billing-service's invoice totals as the tests want them: amounts per invoice, a switch for an outage, and the token
 * and ids of the last call. Replaces the HTTP client (a real server is covered by `HttpBillingTotalsTest`).
 */
class FakeBillingTotals : BillingTotals {
    val amounts = ConcurrentHashMap<UUID, Money>()

    /** What was paid so far per invoice (same currency as its total); an invoice not listed has nothing paid. */
    val paid = ConcurrentHashMap<UUID, Money>()
    var down = false
    var lastToken: String? = null
    var calls = 0

    override fun totals(
        invoiceIds: Collection<UUID>,
        bearerToken: String?,
    ): Map<UUID, InvoiceAmount> {
        calls++
        lastToken = bearerToken
        if (down) throw BillingUnavailableException()
        return invoiceIds.mapNotNull { id -> amounts[id]?.let { id to InvoiceAmount(it, paid[id] ?: Money.zero(it.currency)) } }.toMap()
    }
}

/**
 * work-service's value of logged time as the tests want it: the lines each caller (by token, as work-service decides per
 * caller) gets, a switch for "time tracking off for the firm" (null) and for an outage. Replaces the HTTP client (a real
 * server is covered by `HttpTimeValuesTest`).
 */
class FakeTimeValues : TimeValues {
    val lines = ConcurrentHashMap<String, List<TimeValueLine>>()
    var off = false
    var down = false
    var lastToken: String? = null
    var lastRange: Pair<java.time.LocalDate, java.time.LocalDate>? = null

    override fun values(
        from: java.time.LocalDate,
        to: java.time.LocalDate,
        bearerToken: String?,
    ): List<TimeValueLine>? {
        lastToken = bearerToken
        lastRange = from to to
        if (down) throw TimeValuesUnavailableException()
        if (off) return null
        return lines[bearerToken].orEmpty()
    }
}

/** The time every test lives in: a fixed mid-day in June, the same result at any hour and on any date. */
val TEST_NOW: Instant = Instant.parse("2026-06-15T09:00:00Z")
val FIXED_CLOCK: Clock = Clock.fixed(TEST_NOW, ZoneOffset.UTC)

@TestConfiguration
class TestBeans {
    @Bean
    @Primary
    fun fixedClock(): Clock = FIXED_CLOCK

    @Bean
    @Primary
    fun fakeTimeValues() = FakeTimeValues()

    @Bean
    @Primary
    fun fakeBillingTotals() = FakeBillingTotals()

    @Bean
    fun testTokens() = TestTokens()

    @Bean
    fun tokenVerifier(tokens: TestTokens): TokenVerifier = tokens.verifier()
}

/** Synthetic ids only: a random UUID, never a real identifier. */
fun someone(): String = UUID.randomUUID().toString()

/** Firm reports (AF36) on as well: hours billed, revenue per client, profitability and the CSV export. */
const val REPORTS_ON = "taxfiller.insights.flags.enabled=firm.insights,firm.reports"
