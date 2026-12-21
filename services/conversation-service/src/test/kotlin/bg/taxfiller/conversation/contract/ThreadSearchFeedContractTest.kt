package bg.taxfiller.conversation.contract

import bg.taxfiller.conversation.event.OutboxConversationEventRecorder
import bg.taxfiller.conversation.model.FeatureFlags
import bg.taxfiller.conversation.model.StoredRecord
import bg.taxfiller.conversation.model.ThreadKind
import bg.taxfiller.conversation.service.ThreadSearchFeed
import bg.taxfiller.messaging.OutboxWriter
import bg.taxfiller.messaging.SearchEvents
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.SerializationFeature
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.http.converter.json.Jackson2ObjectMapperBuilder
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID

/** The thread entries of the firm search feed (AX12): when they are made, and that each satisfies the catalogue. */
class ThreadSearchFeedContractTest {
    private val json =
        Jackson2ObjectMapperBuilder
            .json()
            .featuresToDisable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS)
            .build<ObjectMapper>()
    private val now = Instant.parse("2027-01-10T08:00:00Z")
    private val sent = mutableListOf<Pair<String, String>>()
    private val outbox = OutboxWriter { _, subject, payload, _ -> sent += subject to payload }
    private val recorder = OutboxConversationEventRecorder(outbox, json, Clock.fixed(now, ZoneOffset.UTC))
    private val feed = ThreadSearchFeed(recorder) { key, _, _ -> key == FeatureFlags.CONVERSATION_SEARCH }
    private val firm = UUID.randomUUID()
    private val client = UUID.randomUUID()
    private val actor = UUID.randomUUID().toString()

    private fun thread(
        clientId: UUID?,
        status: String = ThreadKind.OPEN,
    ) = StoredRecord(UUID.randomUUID(), firm, clientId, 1, status, json.createObjectNode(), now, now)

    @Test
    fun `entries are made for a new filed thread, a client or state change and a delete, each matching the catalogue`() {
        val created = thread(client)
        feed.changed(actor, null, created)
        val archived = created.copy(status = ThreadKind.ARCHIVED)
        feed.changed(actor, created, archived)
        feed.changed(null, archived, archived.copy(clientId = UUID.randomUUID()))
        feed.changed(actor, archived, null)
        sent.map { it.first } shouldContainExactly
            listOf(SearchEvents.DOC_UPSERTED, SearchEvents.DOC_UPSERTED, SearchEvents.DOC_UPSERTED, SearchEvents.DOC_REMOVED)
        sent.forEach { (subject, payload) -> EventSchemaAssert.assertValid(subject, payload) }
        json.readTree(sent.last().second).has("label") shouldBe false
    }

    @Test
    fun `a feed that is switched off makes nothing`() {
        val off = ThreadSearchFeed(recorder) { _, _, _ -> false }
        val created = thread(client)
        off.changed(actor, null, created)
        off.changed(actor, created, null)
        sent.shouldBeEmpty()
    }

    @Test
    fun `nothing is made for an unfiled thread, a change that moves neither client nor state, or the removal of an unannounced one`() {
        val unfiled = thread(null)
        feed.changed(null, null, unfiled)
        feed.changed(null, unfiled, unfiled.copy(version = 2))
        feed.changed(null, unfiled, null)
        val filed = thread(client)
        feed.changed(actor, filed, filed.copy(version = 2))
        sent.shouldBeEmpty()
    }
}
