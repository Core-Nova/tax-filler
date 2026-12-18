package bg.taxfiller.filing

import bg.taxfiller.filing.event.UserDeletedListener
import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.FutureEvents
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe
import io.kotest.matchers.shouldNotBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.get
import java.util.UUID

/** I16: `user.deleted` erases every case of that taxpayer and is confirmed once through the outbox. */
@SpringBootTest(properties = ["taxfiller.filing.consumer-enabled=false"])
@AutoConfigureMockMvc
@Import(FilingTestBeans::class)
class UserErasureTest : StatusTestBase() {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { FilingTestDatabase.url }
            registry.add("spring.flyway.default-schema") { FilingTestDatabase.schema }
        }

        val TABLES = listOf("answer", "proposal", "item", "taxpayer_details", "computation")
    }

    @Autowired lateinit var listener: UserDeletedListener

    private fun deliver(userId: String) =
        listener.onEvent(
            Event(
                "user.deleted",
                json.writeValueAsBytes(mapOf("eventId" to UUID.randomUUID(), "occurredAt" to "2026-11-17T10:00:00Z", "userId" to userId)),
                UUID.randomUUID().toString(),
                1,
            ),
        )

    /** A case with an answer, details, a proposal, a confirmed item and a stored computation. */
    private fun fullCase(owner: String): TaxCase {
        val case = newCase(owner)
        putAnswer(case.id, bearer(owner)).andExpect { status { isOk() } }
        putDetails(case.id, bearer(owner)).andExpect { status { isOk() } }
        val doc = UUID.randomUUID()
        jdbc
            .sql("insert into proposal (document_id, case_id, doc_type, fields) values (?, ?, 'sb_45_1', '[]'::jsonb)")
            .params(doc, case.id)
            .update()
        jdbc
            .sql(
                "insert into item (id, case_id, document_id, doc_type, field_key, value, source, confirmed_by) " +
                    "values (?, ?, ?, 'sb_45_1', 'k', '\"1\"'::jsonb, 'typed', ?)",
            ).params(UUID.randomUUID(), case.id, doc, UUID.fromString(owner))
            .update()
        jdbc
            .sql("insert into computation (case_id, case_version, rule_pack_version, result) values (?, 99, 'test', '{}'::jsonb)")
            .param(case.id)
            .update()
        return case
    }

    private fun rows(
        table: String,
        caseId: UUID,
    ): Int =
        jdbc
            .sql("select count(*) from $table where case_id = ?")
            .param(caseId)
            .query(Int::class.java)
            .single()

    private fun confirmations(userId: String) =
        jdbc
            .sql("select payload::text from outbox_event where subject = 'user.erasure_completed' and payload->>'userId' = ?")
            .param(userId)
            .query(String::class.java)
            .list()

    @Test
    fun `erases every case of that user with all its data, and nothing of another user`() {
        val gone = user()
        val kept = user()
        val goneCase = fullCase(gone)
        val keptCase = fullCase(kept)
        TABLES.forEach { rows(it, goneCase.id) shouldBe 1 }

        deliver(gone)

        cases.find(goneCase.id) shouldBe null
        TABLES.forEach { rows(it, goneCase.id) shouldBe 0 }
        cases.find(keptCase.id) shouldNotBe null
        TABLES.forEach { rows(it, keptCase.id) shouldBe 1 }
        mvc.get("/v1/cases") { header("Authorization", bearer(gone)) }.andExpect {
            status { isOk() }
            jsonPath("$.length()") { value(0) }
        }
        jdbc
            .sql("select count(*) from erased_user where user_id = ?")
            .param(UUID.fromString(gone))
            .query(Int::class.java)
            .single() shouldBe
            1
    }

    @Test
    fun `PV15b a user_deleted of a newer schema version with unknown fields erases like any other`() {
        val gone = user()
        val kept = user()
        val goneCase = fullCase(gone)
        val keptCase = fullCase(kept)
        val body = """{"eventId":"${UUID.randomUUID()}","occurredAt":"2026-11-17T10:00:00Z","userId":"$gone"}"""
        listener.onEvent(FutureEvents.newerEvent("user.deleted", body))
        cases.find(goneCase.id) shouldBe null
        cases.find(keptCase.id) shouldNotBe null
        confirmations(gone) shouldHaveSize 1
    }

    @Test
    fun `a redelivery erases again but confirms once, with ids and a timestamp only`() {
        val gone = user()
        fullCase(gone)
        deliver(gone)
        deliver(gone)
        val payloads = confirmations(gone)
        payloads shouldHaveSize 1
        val event = json.readTree(payloads.single())
        event["service"].asText() shouldBe "filing-service"
        event["userId"].asText() shouldBe gone
        event.fieldNames().asSequence().toSet() shouldBe setOf("eventId", "occurredAt", "userId", "service")
    }

    @Test
    fun `a user without cases is confirmed too, and a malformed event is dropped`() {
        val nobody = user()
        deliver(nobody)
        confirmations(nobody) shouldHaveSize 1
        listener.onEvent(Event("user.deleted", "not json".toByteArray(), null, 1))
        listener.onEvent(Event("user.deleted", """{"userId":"not-a-uuid"}""".toByteArray(), null, 1))
    }
}
