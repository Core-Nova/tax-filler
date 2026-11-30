package bg.taxfiller.audit

import bg.taxfiller.security.TestTokens
import bg.taxfiller.security.TokenVerifier
import bg.taxfiller.security.authz.DecisionRecord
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

/**
 * Tests run against the PostgreSQL started by `pnpm infra:up` (database `audit`), each JVM in its own throwaway
 * schema. Testcontainers is not used: this machine has no Docker engine on the Windows side. The schema is dropped
 * with CASCADE, which the append-only trigger does not see (it guards rows, not the table).
 */
object TestDatabase {
    private const val BASE = "jdbc:postgresql://localhost:5432/audit"
    private const val USER = "audit_svc"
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

/** A clock a test moves: records join the chain of the day it shows. */
class MutableClock(
    @Volatile var now: Instant = Instant.parse("2026-11-29T10:00:00Z"),
) : Clock() {
    override fun getZone(): ZoneId = ZoneOffset.UTC

    override fun withZone(zone: ZoneId?): Clock = this

    override fun instant(): Instant = now
}

@TestConfiguration
class TestBeans {
    @Bean
    fun testTokens() = TestTokens()

    @Bean
    fun tokenVerifier(tokens: TestTokens): TokenVerifier = tokens.verifier()

    @Bean
    @Primary
    fun testClock(): MutableClock = MutableClock()
}

/** Synthetic subjects and actors: random UUIDs, never a real identifier. */
fun someone(): String = UUID.randomUUID().toString()

/** A decision record as a producer would publish it (DecisionRecords shape). */
fun record(
    subject: String,
    actor: String? = null,
    relationship: String? = if (actor == null) "owner" else "delegate",
    time: String = "2026-11-29T09:00:00.000Z",
    result: String = DecisionRecord.RESULT_ALLOW,
): DecisionRecord =
    DecisionRecord(
        decisionId = UUID.randomUUID().toString(),
        time = time,
        service = "filing-service",
        subject = subject,
        actor = actor,
        relationship = if (result == DecisionRecord.RESULT_ALLOW) relationship else null,
        bundle = if (result == DecisionRecord.RESULT_ALLOW) relationship else null,
        permission = "case.read",
        resourceType = "case",
        resourceId = UUID.randomUUID().toString(),
        result = result,
        reason = if (result == DecisionRecord.RESULT_ALLOW) null else "permission_missing",
        needsSecondApprover = false,
        requestId = "req-1",
        traceId = null,
    )
