package bg.taxfiller.billing

import bg.taxfiller.billing.model.ClientNames
import bg.taxfiller.billing.model.EngagementFee
import bg.taxfiller.billing.model.EngagementFees
import bg.taxfiller.billing.model.StatementLine
import bg.taxfiller.billing.model.StatementSource
import bg.taxfiller.security.TestTokens
import bg.taxfiller.security.TokenVerifier
import bg.taxfiller.security.WorkspaceMembership
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Primary
import org.springframework.test.context.DynamicPropertyRegistry
import java.math.BigDecimal
import java.sql.DriverManager
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicInteger

/**
 * Tests run against the PostgreSQL started by `pnpm infra:up` (database `billing`, created on an older volume by
 * `pnpm vm vm-service-db.sh billing`), each JVM in its own throwaway schema. Testcontainers is not used: this
 * machine has no Docker engine on the Windows side.
 */
object TestDatabase {
    private const val BASE = "jdbc:postgresql://localhost:5432/billing"
    private const val USER = "billing_svc"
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
const val CONSUMERS_OFF = "taxfiller.billing.consumers-enabled=false"
const val RELAY_OFF = "taxfiller.billing.outbox.relay-enabled=false"
const val BILLING_ON =
    "taxfiller.billing.flags.enabled=firm.billing,accountant.slots,billing.saved_methods,billing.direct_debit,billing.statement_matching"

/** `firm.billing` on, the AF40 and AF41c flags at their registry default (off). */
const val BILLING_ONLY = "taxfiller.billing.flags.enabled=firm.billing"
const val SWEEP_OFF = "taxfiller.billing.sweep.enabled=false"

/** The payment provider's webhook key in the tests (made up). */
const val WEBHOOK_SECRET = "test-webhook-secret-not-real"
const val WEBHOOK_SECRET_ON = "taxfiller.billing.payments.webhook-secret=$WEBHOOK_SECRET"

@TestConfiguration
class TestBeans {
    @Bean
    fun testTokens() = TestTokens()

    /** Client tokens for billing-service (P06, V37: filing-service's `plan-performance:write`) are verified too. */
    @Bean
    fun tokenVerifier(tokens: TestTokens): TokenVerifier = tokens.verifier("billing-service")

    /** identity-service stands in as a set of (workspace, person) pairs the tests add. */
    @Bean
    @Primary
    fun fakeWorkspaceMembership(): FakeWorkspaceMembership = FakeWorkspaceMembership()

    /** practice-service stands in as a map of engagements the caller may read (no HTTP in these tests). */
    @Bean
    @Primary
    fun fakeEngagementFees(): FakeEngagementFees = FakeEngagementFees()

    /** document-service stands in as a map of statements the caller may read (AF41c). */
    @Bean
    @Primary
    fun fakeStatements(): FakeStatements = FakeStatements()

    /** practice-service's names stand in as a map of made-up names by client group or entity (AF41c). */
    @Bean
    @Primary
    fun fakeClientNames(): FakeClientNames = FakeClientNames()
}

/** Statements the tests put in by file id; a file not listed is one the caller may not read. Made-up lines only. */
class FakeStatements : StatementSource {
    val files = ConcurrentHashMap<UUID, List<StatementLine>>()
    val reads = AtomicInteger()

    override fun lines(
        documentId: UUID,
        bearerToken: String?,
    ): List<StatementLine>? {
        reads.incrementAndGet()
        return files[documentId]
    }
}

/** Made-up names of client groups and entities, by id. */
class FakeClientNames : ClientNames {
    val names = ConcurrentHashMap<UUID, String>()

    override fun names(
        clientId: UUID,
        entityId: UUID?,
        bearerToken: String?,
    ): List<String> = listOfNotNull(names[clientId], entityId?.let { names[it] })
}

/** Who belongs to which workspace, as identity-service would confirm. */
class FakeWorkspaceMembership : WorkspaceMembership {
    private val members = ConcurrentHashMap.newKeySet<Pair<UUID, String>>()

    fun add(
        workspaceId: String,
        person: String,
    ) {
        members += UUID.fromString(workspaceId) to person
    }

    override fun isMember(
        workspaceId: UUID,
        personId: String,
    ): Boolean = (workspaceId to personId) in members
}

/** Engagement fees the tests put in; an engagement not listed is one the caller may not read. */
class FakeEngagementFees : EngagementFees {
    val fees = ConcurrentHashMap<UUID, EngagementFee>()

    fun add(
        amount: String,
        currency: String = "EUR",
        serviceKey: String = "vat_monthly",
    ): UUID = UUID.randomUUID().also { fees[it] = EngagementFee(serviceKey, BigDecimal(amount), currency) }

    override fun feeOf(
        engagementId: UUID,
        bearerToken: String?,
    ): EngagementFee? = fees[engagementId]
}

/** Synthetic ids only: a random UUID, never a real identifier. */
fun someone(): String = UUID.randomUUID().toString()
