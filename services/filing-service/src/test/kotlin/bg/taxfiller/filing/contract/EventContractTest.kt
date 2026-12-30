package bg.taxfiller.filing.contract

import bg.taxfiller.filing.entity.OutboxRow
import bg.taxfiller.filing.event.NatsCaseUsageEvents
import bg.taxfiller.filing.event.OutboxCaseEventRecorder
import bg.taxfiller.filing.event.OutboxErasureEventRecorder
import bg.taxfiller.filing.event.OutboxHealthErasureEventRecorder
import bg.taxfiller.filing.model.CaseStatus
import bg.taxfiller.filing.model.DataCategory
import bg.taxfiller.filing.model.FieldCounts
import bg.taxfiller.filing.model.StoredComputation
import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.filing.repository.CaseRepository
import bg.taxfiller.filing.repository.ComputationRepository
import bg.taxfiller.filing.repository.OutboxRepository
import bg.taxfiller.filing.service.FiledNoticeService
import bg.taxfiller.filing.service.JobStatusChange
import bg.taxfiller.filing.unit.FixedFlags
import bg.taxfiller.filing.unit.aCase
import bg.taxfiller.messaging.CommandPublisher
import bg.taxfiller.security.Principal
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.SerializationFeature
import io.kotest.matchers.collections.shouldContainAll
import io.kotest.matchers.collections.shouldNotContain
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.mockito.Mockito.`when`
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

            override fun addOnce(
                id: UUID,
                subject: String,
                payloadJson: String,
                createdAt: Instant,
            ): Boolean {
                sent += subject to payloadJson
                return true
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
        recorder.answersChanged(case) // not a firm's client's case: nothing
        sent.map { it.first } shouldNotContain "case.answers_changed"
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
    fun `the outbox events of a firm's client's case carry the firm and match the catalogue`() {
        val case = aCase().copy(firmId = UUID.randomUUID(), firmClientId = UUID.randomUUID())
        val actor = UUID.randomUUID()
        recorder.created(case)
        recorder.statusChanged(case, CaseStatus.READY_FOR_REVIEW, CaseStatus.AWAITING_CLIENT_APPROVAL, 4, actor)
        recorder.approvalStep(case, CaseStatus.AWAITING_CLIENT_APPROVAL, 4, actor)
        recorder.approvalStep(case, CaseStatus.APPROVED, 5, actor)
        recorder.answersChanged(case)
        assertAllValid("case.created", "case.status_changed", "case.awaiting_approval", "case.approved", "case.answers_changed")
        sent.forEach { (_, payload) -> json.readTree(payload)["firmId"].asText() shouldBe case.firmId.toString() }
        json.readTree(sent.first().second)["firmClientId"].asText() shouldBe case.firmClientId.toString()
        val changed = sent.single { it.first == "case.answers_changed" }.second
        json.readTree(changed)["firmClientId"].asText() shouldBe case.firmClientId.toString()
    }

    @Test
    fun `the notice command after a filed return matches the catalogue and carries no amount`() {
        val case = aCase().copy(firmId = UUID.randomUUID(), firmClientId = UUID.randomUUID())
        val notices = FiledNoticeFixture(case, outbox, json, clock)
        notices.send("12.50") shouldBe "case.tax_to_pay"
        notices.send("-3.00") shouldBe "case.refund_due"
        notices.send("0.00") shouldBe null
        assertAllValid("notify.requested")
        sent.forEach { (_, payload) ->
            payload.contains("12.50") shouldBe false
            payload.contains("3.00") shouldBe false
            json.readTree(payload)["recipientAudience"].asText() shouldBe "account"
            json.readTree(payload)["firmId"].asText() shouldBe "00000000-0000-0000-0000-000000000000"
        }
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
    fun `the event of an applied health consent withdrawal matches the catalogue, with and without a version`() {
        val health = OutboxHealthErasureEventRecorder(outbox, json, clock)
        health.erased(aCase(), 4, setOf(UUID.randomUUID()))
        health.erased(aCase(), null, emptySet())
        assertAllValid("case.health_data_erased")
        json.readTree(sent.last().second).has("preparedBefore") shouldBe false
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

/** [FiledNoticeService] over mocked repositories: one job event per call, the stored result's `tax.result` as given. */
class FiledNoticeFixture(
    private val case: TaxCase,
    outbox: OutboxRepository,
    private val json: ObjectMapper,
    private val clock: Clock,
) {
    private val cases = mock(CaseRepository::class.java)
    private val computations = mock(ComputationRepository::class.java)
    private val service = FiledNoticeService(cases, computations, outbox, FixedFlags(on = true), json, clock)

    fun send(result: String): String? {
        `when`(cases.find(case.id)).thenReturn(case)
        val stored =
            StoredComputation(case.id, case.version, "test", null, clock.instant(), json.readTree("""{"tax":{"result":"$result"}}"""))
        `when`(computations.latest(case.id)).thenReturn(stored)
        return service.onJobStatusChanged(JobStatusChange(UUID.randomUUID(), case.firmId!!, "filed", case.id))
    }
}
