package bg.taxfiller.filing.contract

import bg.taxfiller.filing.entity.OutboxRow
import bg.taxfiller.filing.event.NatsCaseUsageEvents
import bg.taxfiller.filing.event.OutboxCaseEventRecorder
import bg.taxfiller.filing.event.OutboxErasureEventRecorder
import bg.taxfiller.filing.model.CaseStatus
import bg.taxfiller.filing.model.DataCategory
import bg.taxfiller.filing.model.FieldCounts
import bg.taxfiller.filing.repository.OutboxRepository
import bg.taxfiller.filing.unit.aCase
import bg.taxfiller.messaging.CommandPublisher
import bg.taxfiller.security.Principal
import com.fasterxml.jackson.databind.SerializationFeature
import io.kotest.matchers.collections.shouldContainAll
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.http.converter.json.Jackson2ObjectMapperBuilder
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID

/** TP05: every event filing-service publishes, built by its own recorders, satisfies contracts/asyncapi/events.yaml. */
class EventContractTest {
    /** The mapper as Spring Boot configures it for the service: dates as ISO strings, not numbers. */
    private val json =
        Jackson2ObjectMapperBuilder
            .json()
            .featuresToDisable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS)
            .build<com.fasterxml.jackson.databind.ObjectMapper>()
    private val clock = Clock.fixed(Instant.parse("2027-01-10T08:00:00Z"), ZoneOffset.UTC)
    private val sent = mutableListOf<Pair<String, String>>()

    private val outbox =
        object : OutboxRepository {
            override fun add(
                id: UUID,
                subject: String,
                payloadJson: String,
                createdAt: Instant,
            ) {
                sent += subject to payloadJson
            }

            override fun claimDue(
                now: Instant,
                limit: Int,
            ): List<OutboxRow> = error("not used")

            override fun markPublished(
                id: UUID,
                at: Instant,
            ) = error("not used")

            override fun markFailed(
                id: UUID,
                attempts: Int,
                nextAttemptAt: Instant,
            ) = error("not used")

            override fun purgePublishedBefore(cutoff: Instant): Int = error("not used")
        }

    private val recorder = OutboxCaseEventRecorder(outbox, json, clock)
    private val publisher =
        object : CommandPublisher {
            override fun publish(
                subject: String,
                messageId: String,
                data: ByteArray,
            ) {
                sent += subject to String(data)
            }
        }
    private val usage = NatsCaseUsageEvents(publisher, json, clock)

    private fun assertAllValid(vararg expected: String) {
        sent.map { it.first }.distinct() shouldContainAll expected.toList()
        sent.forEach { (subject, payload) -> EventSchemaAssert.assertValid(subject, payload) }
    }

    @Test
    fun `the outbox events of a case match the catalogue`() {
        val case = aCase()
        val actor = UUID.randomUUID()
        recorder.created(case)
        recorder.created(case.copy(workspaceId = UUID.randomUUID()))
        recorder.statusChanged(case, CaseStatus.IN_PROGRESS, CaseStatus.READY_FOR_REVIEW, 4, actor)
        recorder.approvalStep(case, CaseStatus.AWAITING_CLIENT_APPROVAL, 5, actor)
        recorder.approvalStep(case, CaseStatus.APPROVED, 6, actor)
        recorder.documentsRequested(case, UUID.randomUUID(), 3, actor)
        DataCategory.entries.forEach { recorder.delegateRead(case, delegate(actor), it) }
        assertAllValid(
            "case.created",
            "case.status_changed",
            "case.awaiting_approval",
            "case.approved",
            "case.documents_requested",
            "case.data_accessed",
        )
    }

    @Test
    fun `the usage events of a case match the catalogue`() {
        val case = aCase()
        usage.answered(case)
        usage.documentsStarted(case)
        usage.proposalConfirmed(case, "sb_45_1", FieldCounts(total = 3, corrected = 1))
        assertAllValid("case.answered", "case.documents_started", "case.proposal_confirmed")
    }

    @Test
    fun `the erasure completed event matches the catalogue`() {
        OutboxErasureEventRecorder(outbox, json).erasureCompleted(UUID.randomUUID(), clock.instant())
        assertAllValid("user.erasure_completed")
    }

    @Test
    fun `the check refuses a payload that breaks the contract`() {
        EventSchemaAssert.problems("case.created", """{"eventId":"nope","caseId":"x"}""").isNotEmpty() shouldBe true
        EventSchemaAssert.problems("case.unknown", "{}").single() shouldBe "case.unknown is not a channel of the catalogue"
    }

    private fun delegate(accountant: UUID) =
        Principal(
            subject = UUID.randomUUID().toString(),
            actor = accountant.toString(),
            roles = emptySet(),
            scopes = emptySet(),
            taxYears = emptySet(),
            sessionId = null,
            delegationId = UUID.randomUUID().toString(),
        )
}
