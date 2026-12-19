package bg.taxfiller.submission

import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.FutureEvents
import bg.taxfiller.submission.entity.PreparationEntity
import bg.taxfiller.submission.event.UserDeletedListener
import bg.taxfiller.submission.repository.PreparationRepository
import com.fasterxml.jackson.databind.ObjectMapper
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe
import io.kotest.matchers.shouldNotBe
import io.kotest.matchers.string.shouldContain
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.dao.DataAccessException
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.get
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate
import java.time.Instant
import java.util.UUID

/** M14: `user.deleted` removes the taxpayer's preparations, which are otherwise immutable. */
@SpringBootTest
@AutoConfigureMockMvc
@Import(SubmissionTestBeans::class)
class UserErasureTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { SubmissionTestDatabase.url }
            registry.add("spring.flyway.default-schema") { SubmissionTestDatabase.schema }
        }
    }

    @Autowired lateinit var listener: UserDeletedListener

    @Autowired lateinit var repository: PreparationRepository

    @Autowired lateinit var jdbc: JdbcClient

    @Autowired lateinit var json: ObjectMapper

    @Autowired lateinit var transactions: PlatformTransactionManager

    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: bg.taxfiller.security.TestTokens

    private fun preparation(
        taxpayer: UUID,
        preparedBy: UUID = taxpayer,
    ): UUID {
        val id = UUID.randomUUID()
        repository.insert(
            PreparationEntity(
                id = id,
                caseId = UUID.randomUUID(),
                caseVersion = 1,
                taxYear = 2026,
                currency = "EUR",
                rulePackVersion = "2026.0.4",
                taxpayerSub = taxpayer,
                preparedBy = preparedBy,
                idempotencyKey = null,
                snapshot = "{}",
                snapshotSha256 = "0".repeat(64),
                createdAt = Instant.parse("2026-12-09T10:00:00Z"),
            ),
        ) shouldBe true
        return id
    }

    private fun deliver(userId: UUID) =
        listener.onEvent(
            Event("user.deleted", json.writeValueAsBytes(mapOf("userId" to userId.toString())), UUID.randomUUID().toString(), 1),
        )

    private fun confirmations(userId: UUID): List<String> =
        jdbc
            .sql("select payload::text from outbox_event where subject = 'user.erasure_completed' and payload->>'userId' = ?")
            .param(userId.toString())
            .query(String::class.java)
            .list()

    @Test
    fun `erases the taxpayer's preparations and nothing else`() {
        val gone = UUID.randomUUID()
        val client = UUID.randomUUID()
        val other = UUID.randomUUID()
        val own1 = preparation(gone)
        val own2 = preparation(gone, preparedBy = UUID.randomUUID())
        val forClient = preparation(client, preparedBy = gone)
        val others = preparation(other)

        deliver(gone)

        repository.find(own1) shouldBe null
        repository.find(own2) shouldBe null
        repository.find(forClient) shouldNotBe null
        repository.find(others) shouldNotBe null
        mvc.get("/v1/preparations/$own1") { header("Authorization", "Bearer ${tokens.user(gone.toString())}") }.andExpect {
            status { isNotFound() }
        }
    }

    @Test
    fun `PV15b a user_deleted of a newer schema version with unknown fields erases like any other`() {
        val gone = UUID.randomUUID()
        val own = preparation(gone)
        val others = preparation(UUID.randomUUID())
        val body = """{"eventId":"${UUID.randomUUID()}","occurredAt":"2026-11-17T10:00:00Z","userId":"$gone"}"""
        listener.onEvent(FutureEvents.newerEvent("user.deleted", body))
        repository.find(own) shouldBe null
        repository.find(others) shouldNotBe null
        confirmations(gone) shouldHaveSize 1
    }

    @Test
    fun `a redelivery confirms once, and the relay publishes the confirmation`() {
        val gone = UUID.randomUUID()
        preparation(gone)
        deliver(gone)
        deliver(gone)
        val payloads = confirmations(gone)
        payloads shouldHaveSize 1
        val event = json.readTree(payloads.single())
        event["service"].asText() shouldBe "submission-service"
        event.fieldNames().asSequence().toSet() shouldBe setOf("eventId", "occurredAt", "userId", "service")
        listener.onEvent(Event("user.deleted", "garbage".toByteArray(), null, 1))
    }

    @Test
    fun `outside the erase path a preparation can still be neither deleted nor changed`() {
        val id = preparation(UUID.randomUUID())
        val delete = assertThrows<DataAccessException> { jdbc.sql("delete from preparation where id = ?").param(id).update() }
        delete.mostSpecificCause.message!! shouldContain "immutable"
        // even with the erase permission an update is refused
        val tx = TransactionTemplate(transactions)
        val update =
            assertThrows<DataAccessException> {
                tx.execute {
                    jdbc.sql("select set_config('submission.erase', 'on', true)").query(String::class.java).single()
                    jdbc.sql("update preparation set case_version = 2 where id = ?").param(id).update()
                }
            }
        update.mostSpecificCause.message!! shouldContain "immutable"
        // the permission ends with its transaction
        deliver(UUID.randomUUID())
        assertThrows<DataAccessException> { jdbc.sql("delete from preparation where id = ?").param(id).update() }
        assertThrows<DataAccessException> { jdbc.sql("truncate preparation").update() }
        repository.find(id) shouldNotBe null
    }
}
