package bg.taxfiller.conversation

import bg.taxfiller.conversation.model.Caller
import bg.taxfiller.conversation.model.ReadableRecord
import bg.taxfiller.conversation.model.RecordReads
import bg.taxfiller.conversation.model.RecordReference
import bg.taxfiller.security.TestTokens
import bg.taxfiller.security.TokenVerifier
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Primary
import org.springframework.test.context.DynamicPropertyRegistry
import java.sql.DriverManager
import java.util.Optional
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

/**
 * Tests run against the PostgreSQL started by `pnpm infra:up` (database `conversation`, created on an older volume by
 * `pnpm vm vm-service-db.sh conversation`), each JVM in its own throwaway schema. Testcontainers is not used: this
 * machine has no Docker engine on the Windows side.
 */
object TestDatabase {
    private const val BASE = "jdbc:postgresql://localhost:5432/conversation"
    private const val USER = "conversation_svc"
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
const val CONSUMERS_OFF = "taxfiller.conversation.consumers-enabled=false"
const val RELAY_OFF = "taxfiller.conversation.outbox.relay-enabled=false"
const val CONVERSATION_ON = "taxfiller.conversation.flags.enabled=firm.conversation"
const val SWEEP_OFF = "taxfiller.conversation.snooze.sweep-enabled=false"

/** The provider secret the tests sign inbound mail with (made up). */
const val INBOUND_SECRET = "test-inbound-secret-not-real"
const val SECRET_ON = "taxfiller.conversation.inbound.signing-secret=$INBOUND_SECRET"

@TestConfiguration
class TestBeans {
    @Bean
    fun testTokens() = TestTokens()

    @Bean
    fun tokenVerifier(tokens: TestTokens): TokenVerifier = tokens.verifier()

    /** Other services' records the tests comment on; this service's own records are decided by the real check. */
    @Bean
    @Primary
    fun fakeRecordOwners(
        @Qualifier("recordReads") real: RecordReads,
    ): FakeRecordOwners = FakeRecordOwners(real)
}

/**
 * The owners of commented records in the tests: a record of another service (`work:job:{id}`) is readable when a test
 * said so ([readable], with its client group), else it is not (404); `conversation:` records go to the real check.
 */
class FakeRecordOwners(
    private val real: RecordReads,
) : RecordReads {
    private val records = ConcurrentHashMap<String, Optional<UUID>>()

    fun readable(
        ref: String,
        clientId: UUID? = null,
    ) {
        records[ref] = Optional.ofNullable(clientId)
    }

    override fun readable(
        caller: Caller,
        ref: RecordReference,
        bearerToken: String?,
    ): ReadableRecord? {
        if (ref.service == "conversation") return real.readable(caller, ref, bearerToken)
        return records[ref.text]?.let { ReadableRecord(it.orElse(null)) }
    }
}

/** Synthetic ids only: a random UUID, never a real identifier. */
fun someone(): String = UUID.randomUUID().toString()
