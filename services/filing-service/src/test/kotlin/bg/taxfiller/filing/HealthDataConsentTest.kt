package bg.taxfiller.filing

import bg.taxfiller.filing.client.BundledPacks
import bg.taxfiller.filing.client.PackHealthData
import bg.taxfiller.filing.crypto.FieldCipher
import bg.taxfiller.filing.event.ConsentDecidedListener
import bg.taxfiller.filing.event.SealingCaseHistoryRecorder
import bg.taxfiller.filing.model.HealthDataCatalogue
import bg.taxfiller.filing.repository.CaseHistoryRepository
import bg.taxfiller.filing.service.UserErasureService
import bg.taxfiller.jurisdictions.bg.testing.Synthetic
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.FutureEvents
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Import
import org.springframework.context.annotation.Primary
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import java.time.Instant
import java.util.UUID

/**
 * V13: with the flag consent.health_data on, a taxpayer's own case accepts and uses health answers and a child's
 * disability marks only with the `health_data` consent identity-service announces (`user.consent_decided`); a withdrawal
 * deletes them, their history values and the stored computations. The stand-in engine's Q2 plays the health question,
 * added to the marks of the case's real pack ([HealthMarksWithQ2]).
 */
@SpringBootTest(
    properties = [
        "taxfiller.filing.consumer-enabled=false",
        "taxfiller.filing.flags.enabled=consent.health_data",
    ],
)
@AutoConfigureMockMvc
@Import(FilingTestBeans::class, HealthMarksWithQ2::class)
class HealthDataConsentTest : CaseApiTestBase() {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { FilingTestDatabase.url }
            registry.add("spring.flyway.default-schema") { FilingTestDatabase.schema }
        }

        val T0: Instant = Instant.parse("2027-01-10T08:00:00Z")
    }

    @Autowired lateinit var listener: ConsentDecidedListener

    @Autowired lateinit var history: CaseHistoryRepository

    @Autowired lateinit var cipher: FieldCipher

    @Autowired lateinit var erasure: UserErasureService

    private val child = Synthetic(41).child()
    private val otherParent = Synthetic(42).person()

    private fun decide(
        userId: String,
        decision: String,
        at: Instant = T0,
        purpose: String = "health_data",
    ) = listener.onEvent(
        Event(
            "user.consent_decided",
            json.writeValueAsBytes(
                mapOf(
                    "eventId" to UUID.randomUUID(),
                    "occurredAt" to at.toString(),
                    "userId" to userId,
                    "purpose" to purpose,
                    "version" to "1",
                    "decision" to decision,
                ),
            ),
            UUID.randomUUID().toString(),
            1,
        ),
    )

    private fun stored(caseId: UUID): Map<String, Any?> = cases.answers(caseId)

    private fun rows(
        sql: String,
        id: UUID,
    ): Int =
        jdbc
            .sql(sql)
            .param(id)
            .query(Int::class.java)
            .single()

    private fun disabledChild(): String {
        val letters = { s: String -> s.filter { it.isLetter() } }
        val parent =
            """{"firstName":"${otherParent.firstName}","lastName":"${letters(otherParent.familyName)}","personalId":"${otherParent.egn}"}"""
        return fullDetails(
            ""","taxResidence":"BG","children":[{"firstName":"${child.firstName}","lastName":"${letters(child.familyName)}",""" +
                """"personalId":"${child.egn}","residence":"BG","role":"parent","notInStateCare":true,"disabled":true,""" +
                """"disabilityDecision":{"number":"0042","date":"2024-02-01"},"otherParent":$parent}]""",
        )
    }

    @Test
    fun `without the consent a health answer is refused, a none answer is kept, and with it the answer is stored`() {
        val owner = user()
        val case = newCase(owner)
        putAnswer(case.id, bearer(owner), "Q1", "a").andExpect { status { isOk() } }
        putAnswer(case.id, bearer(owner), "Q2", "yes").andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("health_consent_required") }
        }
        putAnswer(case.id, bearer(owner), "Q2", "no").andExpect { status { isOk() } }

        decide(owner, "given")
        putAnswer(case.id, bearer(owner), "Q2", "yes").andExpect { status { isOk() } }
        stored(case.id)["Q2"] shouldBe "yes"
    }

    @Test
    fun `without the consent the engine never sees a stored health answer`() {
        val owner = user()
        val case = newCase(owner)
        putAnswer(case.id, bearer(owner), "Q1", "a").andExpect { status { isOk() } }
        // an answer stored before the rule (flag off then)
        jdbc
            .sql("insert into answer (case_id, question_key, value, answered_by) values (?, 'Q2', '\"yes\"'::jsonb, ?)")
            .params(case.id, UUID.fromString(owner))
            .update()

        getJson("/v1/cases/${case.id}/computation", bearer(owner)).andExpect { status { isOk() } }
        engine.lastInput!!.answers.keys shouldBe setOf("Q1")

        decide(owner, "given")
        jdbc.sql("delete from computation where case_id = ?").param(case.id).update()
        getJson("/v1/cases/${case.id}/computation", bearer(owner)).andExpect { status { isOk() } }
        engine.lastInput!!.answers.keys shouldBe setOf("Q1", "Q2")
    }

    @Test
    fun `a withdrawal deletes the health answer, its history and the computations, and nothing of another account`() {
        val owner = user()
        val other = user()
        val case = newCase(owner)
        val kept = newCase(other)
        listOf(owner to case, other to kept).forEach { (who, c) ->
            decide(who, "given")
            putAnswer(c.id, bearer(who), "Q1", "a").andExpect { status { isOk() } }
            putAnswer(c.id, bearer(who), "Q2", "yes").andExpect { status { isOk() } }
            getJson("/v1/cases/${c.id}/computation", bearer(who)).andExpect { status { isOk() } }
        }
        val before = version(case.id)

        decide(owner, "withdrawn", T0.plusSeconds(60))

        stored(case.id).keys shouldBe setOf("Q1")
        rows("select count(*) from case_history where case_id = ? and subject = 'Q2'", case.id) shouldBe 0
        rows("select count(*) from computation where case_id = ?", case.id) shouldBe 0
        version(case.id) shouldBe before + 1
        val marker = history.forCase(case.id).last()
        marker.kind shouldBe "answer_cleared"
        marker.subject shouldBe "health_data"
        marker.old shouldBe null
        marker.new shouldBe null
        stored(kept.id)["Q2"] shouldBe "yes"
        rows("select count(*) from computation where case_id = ?", kept.id) shouldBe 1

        putAnswer(case.id, bearer(owner), "Q2", "yes").andExpect { status { isForbidden() } }
    }

    @Test
    fun `a withdrawal clears the children's disability marks, stored and in the sealed history`() {
        val owner = user()
        val case = newCase(owner)
        putDetails(case.id, bearer(owner), disabledChild()).andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("health_consent_required") }
        }
        decide(owner, "given")
        putDetails(case.id, bearer(owner), disabledChild()).andExpect { status { isOk() } }

        decide(owner, "withdrawn", T0.plusSeconds(60))

        val details = body(getJson("/v1/cases/${case.id}/details", bearer(owner)))["stored"]
        details["children"][0]["disabled"].asBoolean() shouldBe false
        (details["children"][0].get("disabilityDecision")?.isNull ?: true) shouldBe true
        details["details"].has("children.disabled_count") shouldBe false
        details["children"][0]["firstName"].asText() shouldBe child.firstName
        history.forCase(case.id).filter { it.kind == "details_changed" }.forEach { entry ->
            val opened = cipher.decrypt(entry.new!!, case.id, SealingCaseHistoryRecorder.NEW)
            opened shouldNotContain "0042"
            json.readTree(opened)["children"][0]["disabled"].asBoolean() shouldBe false
        }
    }

    @Test
    fun `an older decision never overwrites a newer one, other purposes and malformed events change nothing`() {
        val owner = user()
        val case = newCase(owner)
        decide(owner, "withdrawn", T0.plusSeconds(60))
        decide(owner, "given", T0)
        decide(owner, "given", T0.plusSeconds(120), purpose = "terms")
        listener.onEvent(Event("user.consent_decided", "not json".toByteArray(), null, 1))
        listener.onEvent(Event("user.consent_decided", """{"purpose":"health_data","userId":"x"}""".toByteArray(), null, 1))
        putAnswer(case.id, bearer(owner), "Q1", "a").andExpect { status { isOk() } }
        putAnswer(case.id, bearer(owner), "Q2", "yes").andExpect { status { isForbidden() } }
    }

    @Test
    fun `PV15b a consent event of a newer schema version with unknown fields is read like any other`() {
        val owner = user()
        val case = newCase(owner)
        val body =
            """{"eventId":"${UUID.randomUUID()}","occurredAt":"$T0","userId":"$owner","purpose":"health_data",""" +
                """"version":"1","decision":"given"}"""
        listener.onEvent(FutureEvents.newerEvent("user.consent_decided", body))
        putAnswer(case.id, bearer(owner), "Q1", "a").andExpect { status { isOk() } }
        putAnswer(case.id, bearer(owner), "Q2", "yes").andExpect { status { isOk() } }
    }

    @Test
    fun `the account erasure takes the consent decision with it`() {
        val owner = user()
        decide(owner, "given")
        rows("select count(*) from health_consent where taxpayer_id = ?", UUID.fromString(owner)) shouldBe 1
        erasure.erase(UUID.fromString(owner))
        rows("select count(*) from health_consent where taxpayer_id = ?", UUID.fromString(owner)) shouldBe 0
    }
}

/** The pack's own health marks (V35) plus the stand-in engine's Q2, whose "none" answer is `no`, and a marked document type. */
@TestConfiguration
class HealthMarksWithQ2 {
    @Bean
    @Primary
    fun packMarksAndQ2(): HealthDataCatalogue {
        val packs = PackHealthData(BundledPacks())
        return HealthDataCatalogue { j ->
            val marks = packs.of(j)
            marks.copy(answers = marks.answers + ("Q2" to setOf("no")), documentTypes = setOf("test_disability_paper"))
        }
    }
}
