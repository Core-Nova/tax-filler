package bg.taxfiller.work

import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.FirmEvents
import bg.taxfiller.messaging.MemberAbsenceSet
import bg.taxfiller.messaging.MemberJoined
import bg.taxfiller.security.TestTokens
import bg.taxfiller.work.event.MemberEventsListener
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.post
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** Row-level security on slice C's tables: a query sees only the rows of the firm it bound, and none without one. */
class PlanningIsolationTest : WorkTestBase() {
    @Autowired lateinit var members: MemberEventsListener

    private fun count(
        table: String,
        firm: String?,
    ): Int = inFirm(firm) { jdbc.sql("select count(*) from $table").query(Int::class.java).single() }

    @Test
    fun `slice C's tables show a query only the rows of the firm it bound`() {
        val firm = newFirm()
        val firmId = UUID.fromString(firm)
        val partner = partner(firm)
        create("deadlines", partner, mapOf("entityId" to someone(), "ruleKey" to "example", "due" to "2026-12-20")).status shouldBe 201
        create("time-entries", partner, mapOf("memberId" to partner.sub, "date" to "2026-12-08", "minutes" to 15)).status shouldBe 201
        val rule =
            mapOf(
                "name" to "Example",
                "trigger" to mapOf("event" to "job.assigned"),
                "action" to
                    mapOf("command" to "notify.requested", "params" to mapOf("eventKey" to "work.example", "recipients" to "job_members")),
            )
        create("automations", partner, rule).status shouldBe 201
        newJob(partner, extra = mapOf("preparerId" to partner.sub))
        val membership = UUID.randomUUID()
        val joined = MemberJoined(UUID.randomUUID(), Instant.now(), firmId, firmId, membership, UUID.randomUUID(), listOf("assistant"))
        members.onJoined(Event(FirmEvents.MEMBER_JOINED, json.writeValueAsBytes(joined), joined.eventId.toString(), 1))
        val day = LocalDate.parse("2026-12-21")
        val away = MemberAbsenceSet(UUID.randomUUID(), Instant.now(), firmId, firmId, membership, UUID.randomUUID(), day, day, null)
        members.onAbsenceSet(Event(FirmEvents.ABSENCE_SET, json.writeValueAsBytes(away), away.eventId.toString(), 1))
        val tables = listOf("deadline", "time_entry", "timesheet", "automation", "automation_run", "member_directory", "member_absence")
        tables.forEach { table ->
            (count(table, firm) > 0) shouldBe true
            count(table, newFirm()) shouldBe 0
            count(table, null) shouldBe 0
        }
        inFirm(newFirm()) { jdbc.sql("update timesheet set data = data").update() } shouldBe 0
    }
}

/** `firm.work` on but deadline generation at its registry default (off): `/v1/deadlines/generate` answers 404. */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, WORK_ON, SWEEP_OFF])
@AutoConfigureMockMvc
@Import(TestBeans::class)
class DeadlineGenerationOffTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) = databaseProperties(registry)
    }

    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    @Test
    fun `without the flag generation is not found`() {
        val partner = tokens.member(someone(), someone(), listOf("partner"))
        mvc.post("/v1/deadlines/generate?year=2026") { header("Authorization", "Bearer $partner") }.andExpect { status { isNotFound() } }
    }
}
