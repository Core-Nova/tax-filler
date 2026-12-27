package bg.taxfiller.practice.contract

import bg.taxfiller.messaging.OutboxWriter
import bg.taxfiller.messaging.PracticeEvents
import bg.taxfiller.messaging.SearchEvents
import bg.taxfiller.practice.event.AccessFacts
import bg.taxfiller.practice.event.EngagementFacts
import bg.taxfiller.practice.event.EngagementScope
import bg.taxfiller.practice.event.OutboxPracticeEventRecorder
import bg.taxfiller.practice.event.PracticeEventRecorder
import bg.taxfiller.practice.event.SearchDocFacts
import bg.taxfiller.practice.event.SelfSignedUpFacts
import bg.taxfiller.records.PortalGrant
import com.fasterxml.jackson.databind.SerializationFeature
import io.kotest.matchers.collections.shouldContainAll
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.http.converter.json.Jackson2ObjectMapperBuilder
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import java.util.UUID

/** TP05: every event practice-service records in its outbox, built by its own recorder, satisfies contracts/asyncapi/events.yaml. */
class EventContractTest {
    /** The mapper as Spring Boot configures it for the service: dates as ISO strings, not numbers. */
    private val json =
        Jackson2ObjectMapperBuilder
            .json()
            .featuresToDisable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS)
            .build<com.fasterxml.jackson.databind.ObjectMapper>()
    private val now = Instant.parse("2027-01-10T08:00:00Z")
    private val sent = mutableListOf<Pair<String, String>>()
    private val outbox = OutboxWriter { _, subject, payload, _ -> sent += subject to payload }
    private val recorder = OutboxPracticeEventRecorder(outbox, json, Clock.fixed(now, ZoneOffset.UTC))

    private fun id() = UUID.randomUUID()

    private val firm = id()
    private val actor = id().toString()
    private val client = id()
    private val facts =
        EngagementFacts(id(), id(), "income_tax_return", "2026", EngagementScope(client, LocalDate.of(2026, 1, 1), null, true))

    private fun assertAllValid(vararg expected: String) {
        sent.map { it.first }.distinct() shouldContainAll expected.toList()
        sent.forEach { (subject, payload) -> EventSchemaAssert.assertValid(subject, payload) }
    }

    @Test
    fun `the client events match the catalogue`() {
        recorder.clientStatusChanged(firm, actor, client, "prospect", "client")
        recorder.clientStatusChanged(firm, null, client, "client", "leaving")
        recorder.clientAccessChanged(firm, actor, client, AccessFacts(true, listOf(actor, id().toString()), actor, id().toString()))
        recorder.clientAccessChanged(firm, actor, client, AccessFacts(false, emptyList(), null))
        assertAllValid(PracticeEvents.CLIENT_STATUS_CHANGED, PracticeEvents.CLIENT_ACCESS_CHANGED)
    }

    @Test
    fun `the engagement and proposal events match the catalogue`() {
        recorder.engagementCreated(firm, actor, facts)
        recorder.engagementEnded(firm, null, facts.copy(scope = facts.scope!!.copy(endsOn = LocalDate.of(2026, 6, 30))))
        recorder.engagementCreated(firm, actor, facts.copy(scope = null))
        recorder.proposalSent(firm, actor, id(), client)
        recorder.proposalSigned(firm, null, id(), client, listOf(facts, facts.copy(engagementId = id())))
        recorder.proposalSigned(firm, null, id(), client, emptyList())
        recorder.poaSigned(firm, actor, id(), client)
        assertAllValid(
            PracticeEvents.ENGAGEMENT_CREATED,
            PracticeEvents.ENGAGEMENT_ENDED,
            PracticeEvents.PROPOSAL_SENT,
            PracticeEvents.PROPOSAL_SIGNED,
            PracticeEvents.POA_SIGNED,
        )
    }

    @Test
    fun `the portal access events match the catalogue`() {
        val grant = PortalGrant(id(), client, id().toString(), setOf("sign", "upload"), setOf(id()), true)
        recorder.portalAccessChanged(firm, actor, id(), grant, "active")
        recorder.portalAccessChanged(firm, null, id(), grant.copy(accountSub = null, active = false, entityIds = emptySet()), "deleted")
        recorder.portalAccessChanged(firm, null, id(), grant, "active", PracticeEventRecorder.ORIGIN_SELF_SIGNUP)
        assertAllValid(PracticeEvents.PORTAL_ACCESS_CHANGED)
        sent.map { json.readTree(it.second).path("origin").asText() } shouldBe listOf("invitation", "invitation", "self_signup")
    }

    @Test
    fun `the self sign-up event matches the catalogue and carries ids only`() {
        recorder.clientSelfSignedUp(firm, SelfSignedUpFacts(client, id(), id()))
        assertAllValid(OutboxPracticeEventRecorder.CLIENT_SELF_SIGNED_UP)
        val payload = json.readTree(sent.single().second)
        payload.fieldNames().asSequence().toSet() shouldBe
            setOf("eventId", "occurredAt", "firmId", "actorId", "clientId", "leadId", "portalAccessId", "source")
    }

    @Test
    fun `the search feed and the notify command match the catalogue`() {
        val doc = SearchDocFacts("client", id(), client, "client", "Synthetic Client Ltd")
        recorder.searchDocUpserted(firm, actor, doc)
        recorder.searchDocUpserted(firm, null, doc.copy(state = null, label = null))
        recorder.searchDocRemoved(firm, actor, doc)
        recorder.notifyRequested(firm, "practice.poa.expiring_7", listOf(id().toString()), mapOf("poaId" to id().toString()), "member")
        recorder.notifyRequested(
            firm,
            "practice.proposal.reminder",
            listOf(id().toString()),
            mapOf("proposalId" to id().toString()),
            "contact",
        )
        assertAllValid(SearchEvents.DOC_UPSERTED, SearchEvents.DOC_REMOVED, "notify.requested")
    }

    @Test
    fun `a payload that breaks the contract is refused`() {
        EventSchemaAssert.problems("practice.poa.signed.v1", """{"eventId":"nope"}""").isNotEmpty() shouldBe true
        EventSchemaAssert.problems("practice.nothing", "{}").single() shouldBe "practice.nothing is not a channel of the catalogue"
    }
}
