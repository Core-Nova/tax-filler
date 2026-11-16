package bg.taxfiller.filing

import bg.taxfiller.messaging.CaseEvent
import bg.taxfiller.messaging.CommandPublisher
import bg.taxfiller.messaging.ProposalConfirmed
import com.fasterxml.jackson.module.kotlin.readValue
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.post
import org.springframework.test.web.servlet.put
import java.time.Clock
import java.util.UUID
import java.util.concurrent.CopyOnWriteArrayList

/** The case events of contracts/events/usage.md: when they go out, how often and with what. */
@SpringBootTest(properties = ["taxfiller.filing.consumer-enabled=false"])
@AutoConfigureMockMvc
@Import(FilingTestBeans::class)
class UsageEventsTest : DocumentsTestBase() {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { FilingTestDatabase.url }
            registry.add("spring.flyway.default-schema") { FilingTestDatabase.schema }
        }
    }

    @Autowired lateinit var usage: CapturingCaseUsage

    @Autowired lateinit var intake: ProposalIntake

    private fun createCase(auth: String) =
        mvc.post("/cases") {
            header("Authorization", auth)
            contentType = MediaType.APPLICATION_JSON
            content = """{"taxYear":2026}"""
        }

    private fun answer(
        auth: String,
        caseId: UUID,
        key: String,
        value: String,
    ) = mvc.put("/cases/$caseId/answers/$key") {
        header("Authorization", auth)
        contentType = MediaType.APPLICATION_JSON
        content = """{"value":"$value"}"""
    }

    private fun caseIdOf(owner: String) = cases.listFor(UUID.fromString(owner)).single().id

    private fun scannedFields(eik: String): List<Map<String, Any?>> =
        listOf(
            mapOf("key" to "employer_eik", "type" to "eik", "value" to eik, "confidence" to 0.97, "page" to 1),
            mapOf("key" to "taxable_income", "type" to "money", "value" to "12345.60", "confidence" to 0.62, "page" to 1),
        )

    @Test
    fun `creating a case publishes case created once, asking again does not`() {
        val owner = user()
        val auth = bearer(owner)
        createCase(auth).andExpect { status { isOk() } }
        createCase(auth).andExpect { status { isOk() } }
        val id = caseIdOf(owner)
        usage.of("case.created", id).single().taxYear shouldBe 2026
    }

    @Test
    fun `only the first answer of a case publishes case answered`() {
        val owner = user()
        val auth = bearer(owner)
        createCase(auth)
        val id = caseIdOf(owner)
        usage.of("case.answered", id) shouldHaveSize 0
        answer(auth, id, "Q1", "a").andExpect { status { isOk() } }
        answer(auth, id, "Q3", "x").andExpect { status { isOk() } }
        answer(auth, id, "Q1", "b").andExpect { status { isOk() } }
        usage.of("case.answered", id) shouldHaveSize 1
    }

    @Test
    fun `a refused answer is not the first answer`() {
        val owner = user()
        val auth = bearer(owner)
        createCase(auth)
        val id = caseIdOf(owner)
        answer(auth, id, "Q1", "zzz").andExpect { status { isBadRequest() } }
        usage.of("case.answered", id) shouldHaveSize 0
        answer(auth, id, "Q1", "a").andExpect { status { isOk() } }
        usage.of("case.answered", id) shouldHaveSize 1
    }

    @Test
    fun `documents started is published once, at the first confirmed or typed document`() {
        val owner = user()
        val case = newCase(owner)
        val auth = bearer(owner)
        val eik = synthetic.eik()
        val docA = UUID.randomUUID()
        val docB = UUID.randomUUID()
        intake.handle("document.extracted", extractedEvent(case, docA))
        intake.handle("document.extracted", extractedEvent(case, docB))
        usage.of("case.documents_started", case.id) shouldHaveSize 0

        confirm(auth, case.id, docA, """{"employer_eik":"$eik","taxable_income":"1"}""").andExpect { status { isOk() } }
        usage.of("case.documents_started", case.id) shouldHaveSize 1
        confirm(auth, case.id, docB, """{"employer_eik":"$eik","taxable_income":"2"}""").andExpect { status { isOk() } }
        manual(auth, case.id, UUID.randomUUID(), "other", """{"description":"x"}""").andExpect { status { isOk() } }
        usage.of("case.documents_started", case.id) shouldHaveSize 1
        usage.of("case.proposal_confirmed", case.id) shouldHaveSize 2
    }

    @Test
    fun `a hand-typed document alone starts documents and confirms no proposal`() {
        val owner = user()
        val case = newCase(owner)
        manual(bearer(owner), case.id, UUID.randomUUID(), "other", """{"description":"x"}""").andExpect { status { isOk() } }
        usage.of("case.documents_started", case.id) shouldHaveSize 1
        usage.of("case.proposal_confirmed", case.id) shouldHaveSize 0
    }

    @Test
    fun `proposal confirmed counts the fields and the ones the user changed`() {
        val owner = user()
        val case = newCase(owner)
        val doc = UUID.randomUUID()
        val eik = synthetic.eik()
        intake.handle("document.extracted", extractedEvent(case, doc, fields = scannedFields(eik)))

        // same eik, same amount written differently, one field typed that the scanner missed: 1 of 3 corrected
        confirm(bearer(owner), case.id, doc, """{"employer_eik":"$eik","taxable_income":"12345.6","tax_year":"2026"}""")
            .andExpect { status { isOk() } }
        val seen = usage.of("case.proposal_confirmed", case.id).single()
        seen.docType shouldBe "sb_45_1"
        seen.counts shouldBe FieldCounts(total = 3, corrected = 1)
    }

    @Test
    fun `a changed value counts as corrected`() {
        val owner = user()
        val case = newCase(owner)
        val doc = UUID.randomUUID()
        val eik = synthetic.eik()
        intake.handle("document.extracted", extractedEvent(case, doc, fields = scannedFields(eik)))
        confirm(bearer(owner), case.id, doc, """{"employer_eik":"$eik","taxable_income":"99.00"}""").andExpect { status { isOk() } }
        usage.of("case.proposal_confirmed", case.id).single().counts shouldBe FieldCounts(total = 2, corrected = 1)
    }

    @Test
    fun `payloads on the wire match the contract and carry no values`() {
        val seen = CopyOnWriteArrayList<Triple<String, String, ByteArray>>()
        val publisher =
            object : CommandPublisher {
                override fun publish(
                    subject: String,
                    messageId: String,
                    data: ByteArray,
                ) {
                    seen += Triple(subject, messageId, data)
                }
            }
        val events = NatsCaseUsageEvents(publisher, json, Clock.systemUTC())
        val case = newCase(user())

        events.created(case)
        events.proposalConfirmed(case, "sb_45_1", FieldCounts(3, 1))

        seen.map { it.first } shouldBe listOf("case.created", "case.proposal_confirmed")
        val created = json.readValue<CaseEvent>(seen[0].third)
        created.caseId shouldBe case.id
        created.taxYear shouldBe 2026
        created.eventId.toString() shouldBe seen[0].second
        val confirmed = json.readValue<ProposalConfirmed>(seen[1].third)
        confirmed.docType shouldBe "sb_45_1"
        confirmed.fieldsTotal shouldBe 3
        confirmed.fieldsCorrected shouldBe 1
        confirmed.eventId.toString() shouldBe seen[1].second
        json
            .readTree(seen[1].third)
            .fieldNames()
            .asSequence()
            .toSet() shouldBe
            setOf("eventId", "occurredAt", "caseId", "taxYear", "docType", "fieldsTotal", "fieldsCorrected")
    }

    @Test
    fun `a publish failure is swallowed`() {
        val failing =
            object : CommandPublisher {
                override fun publish(
                    subject: String,
                    messageId: String,
                    data: ByteArray,
                ) = error("nats is away")
            }
        NatsCaseUsageEvents(failing, json, Clock.systemUTC()).created(newCase(user()))
    }
}
