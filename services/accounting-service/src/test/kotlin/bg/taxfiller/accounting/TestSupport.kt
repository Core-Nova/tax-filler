package bg.taxfiller.accounting

import bg.taxfiller.security.TestTokens
import bg.taxfiller.security.TokenVerifier
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Primary
import org.springframework.test.context.DynamicPropertyRegistry
import java.sql.DriverManager
import java.util.UUID

/**
 * Tests run against the PostgreSQL started by `pnpm infra:up` (database `accounting`, created on an older volume by
 * `pnpm vm vm-service-db.sh accounting`), each JVM in its own throwaway schema. `ACCOUNTING_TEST_DB_URL` and
 * `ACCOUNTING_TEST_DB_USER` name another database whose role may create a schema, for a machine without that database.
 * Testcontainers is not used: this machine has no Docker engine on the Windows side.
 */
object TestDatabase {
    private val base = System.getenv("ACCOUNTING_TEST_DB_URL") ?: "jdbc:postgresql://localhost:5432/accounting"
    val user: String = System.getenv("ACCOUNTING_TEST_DB_USER") ?: "accounting_svc"
    private const val PASSWORD = "dev-service"

    val schema: String = "test_" + System.nanoTime().toString(36)

    val url: String by lazy {
        DriverManager.getConnection(base, user, PASSWORD).use { c ->
            c.createStatement().use { it.execute("create schema \"$schema\"") }
        }
        Runtime.getRuntime().addShutdownHook(
            Thread {
                runCatching {
                    DriverManager.getConnection(base, user, PASSWORD).use { c ->
                        c.createStatement().use { it.execute("drop schema if exists \"$schema\" cascade") }
                    }
                }
            },
        )
        "$base?currentSchema=$schema"
    }
}

fun databaseProperties(registry: DynamicPropertyRegistry) {
    registry.add("spring.datasource.url") { TestDatabase.url }
    registry.add("spring.datasource.username") { TestDatabase.user }
    registry.add("spring.flyway.default-schema") { TestDatabase.schema }
}

/** The test application: NATS consumers and the relay off (tests drive them), the service's flags on. */
const val CONSUMERS_OFF = "taxfiller.accounting.consumers-enabled=false"
const val RELAY_OFF = "taxfiller.accounting.outbox.relay-enabled=false"
const val ACCOUNTING_ON =
    "taxfiller.accounting.flags.enabled=firm.accounting,firm.payroll,firm.bookkeeping,firm.corporate_tax"
const val PAYROLL_OFF = "taxfiller.accounting.flags.enabled=firm.accounting"
const val BOOKKEEPING_OFF = "taxfiller.accounting.flags.enabled=firm.accounting,firm.payroll"
const val RESEAL_OFF = "taxfiller.accounting.crypto.reseal-enabled=false"

@TestConfiguration
class TestBeans {
    @Bean
    fun testTokens() = TestTokens()

    @Bean
    fun tokenVerifier(tokens: TestTokens): TokenVerifier = tokens.verifier()

    @Bean
    @Primary
    fun fakeVatEngine(): FakeVatEngine = FakeVatEngine()

    @Bean
    @Primary
    fun fakePayrollEngine(): FakePayrollEngine = FakePayrollEngine()

    @Bean
    @Primary
    fun fakeCorporateEngine(): FakeCorporateEngine = FakeCorporateEngine()

    @Bean
    @Primary
    fun fakeAssetTaxCaps(): FakeAssetTaxCaps = FakeAssetTaxCaps()

    @Bean
    @Primary
    fun fakeEntities(): FakeEntities = FakeEntities()
}

/** Synthetic ids only: a random UUID, never a real identifier. */
fun someone(): String = UUID.randomUUID().toString()
