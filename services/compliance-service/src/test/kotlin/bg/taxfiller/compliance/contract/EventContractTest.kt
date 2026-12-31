package bg.taxfiller.compliance.contract

import bg.taxfiller.compliance.event.AmlFileFacts
import bg.taxfiller.compliance.event.EvidenceRelease
import bg.taxfiller.compliance.event.NotifyCommand
import bg.taxfiller.compliance.event.OutboxComplianceEventRecorder
import bg.taxfiller.messaging.ComplianceEvents
import bg.taxfiller.messaging.EvidenceAnswer
import bg.taxfiller.messaging.EvidenceReleaseReasons
import bg.taxfiller.messaging.OutboxWriter
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.SerializationFeature
import io.kotest.matchers.collections.shouldContainAll
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.http.converter.json.Jackson2ObjectMapperBuilder
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID

/** TP05: every event compliance-service records in its outbox, built by its own recorder, satisfies contracts/asyncapi/events.yaml. */
class EventContractTest {
    /** The mapper as Spring Boot configures it for the service: dates as ISO strings, not numbers. */
    private val json =
        Jackson2ObjectMapperBuilder
            .json()
            .featuresToDisable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS)
            .build<ObjectMapper>()
    private val now = Instant.parse("2027-01-10T08:00:00Z")
    private val sent = mutableListOf<Pair<String, String>>()
    private val outbox = OutboxWriter { _, subject, payload, _ -> sent += subject to payload }
    private val recorder = OutboxComplianceEventRecorder(outbox, json, Clock.fixed(now, ZoneOffset.UTC))

    private fun id() = UUID.randomUUID()

    private val firm = id()
    private val actor = id().toString()

    private fun assertAllValid(vararg expected: String) {
        sent.map { it.first }.distinct() shouldContainAll expected.toList()
        sent.forEach { (subject, payload) -> EventSchemaAssert.assertValid(subject, payload) }
    }

    @Test
    fun `the AML file events match the catalogue`() {
        val file = AmlFileFacts(firm, id(), id(), "high")
        recorder.amlFile(ComplianceEvents.AML_SUBMITTED, actor, file.copy(rating = null))
        recorder.amlFile(ComplianceEvents.AML_HIGH_RISK, actor, file)
        recorder.amlFile(ComplianceEvents.AML_APPROVED, null, file.copy(rating = "low"))
        recorder.amlFile(ComplianceEvents.AML_REREVIEW_DUE, null, file)
        assertAllValid(
            ComplianceEvents.AML_SUBMITTED,
            ComplianceEvents.AML_HIGH_RISK,
            ComplianceEvents.AML_APPROVED,
            ComplianceEvents.AML_REREVIEW_DUE,
        )
    }

    @Test
    fun `the release of evidence matches the catalogue and carries ids and a code only`() {
        recorder.evidenceReleased(null, EvidenceRelease(firm, id(), listOf(id(), id()), EvidenceReleaseReasons.RETENTION_ENDED))
        recorder.evidenceReleased(actor, EvidenceRelease(firm, id(), listOf(id()), EvidenceReleaseReasons.DETACHED))
        assertAllValid(ComplianceEvents.AML_EVIDENCE_RELEASED)
        json
            .readTree(sent.last().second)
            .fieldNames()
            .asSequence()
            .toSet() shouldBe
            setOf("eventId", "occurredAt", "firmId", "actorId", "amlFileId", "documentIds", "reason")
    }

    @Test
    fun `the answer about evidence matches the catalogue`() {
        recorder.evidenceChecked(firm, listOf(EvidenceAnswer(id(), now, true), EvidenceAnswer(id(), now, false)))
        assertAllValid(ComplianceEvents.AML_EVIDENCE_CHECKED)
    }

    @Test
    fun `the notify command matches the catalogue`() {
        recorder.notifyRequested(
            actor,
            NotifyCommand(
                firm,
                "compliance.aml.rereview_due",
                listOf(id().toString()),
                mapOf("amlFileId" to id().toString()),
                "member",
            ),
        )
        json.readTree(sent.single { it.first == "notify.requested" }.second)["recipientAudience"].asText() shouldBe "member"
        assertAllValid("notify.requested")
    }

    @Test
    fun `a payload that breaks the contract is refused`() {
        EventSchemaAssert.problems("compliance.aml.approved.v1", """{"eventId":"nope"}""").isNotEmpty() shouldBe true
        EventSchemaAssert.problems("compliance.nothing", "{}").single() shouldBe "compliance.nothing is not a channel of the catalogue"
    }
}
