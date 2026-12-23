package bg.taxfiller.conversation.contract

import bg.taxfiller.conversation.event.ChatReadFacts
import bg.taxfiller.conversation.event.MessageFacts
import bg.taxfiller.conversation.event.NotifyCommand
import bg.taxfiller.conversation.event.OutboxConversationEventRecorder
import bg.taxfiller.conversation.event.OutboxLiveChatEvents
import bg.taxfiller.conversation.event.TaskCommand
import bg.taxfiller.conversation.event.TriageFacts
import bg.taxfiller.conversation.model.Feedback
import bg.taxfiller.conversation.model.FeedbackFacts
import bg.taxfiller.conversation.model.FeedbackKinds
import bg.taxfiller.messaging.ConversationEvents
import bg.taxfiller.messaging.OutboxWriter
import bg.taxfiller.messaging.WorkEvents
import com.fasterxml.jackson.databind.ObjectMapper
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

/** TP05: every event conversation-service records in its outbox, built by its own recorders, satisfies contracts/asyncapi/events.yaml. */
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
    private val clock = Clock.fixed(now, ZoneOffset.UTC)
    private val recorder = OutboxConversationEventRecorder(outbox, json, clock)
    private val liveChat = OutboxLiveChatEvents(outbox, json, clock)

    private fun id() = UUID.randomUUID()

    private val firm = id()
    private val actor = id().toString()
    private val message = MessageFacts(firm, id(), id(), id(), "email")

    private fun assertAllValid(vararg expected: String) {
        sent.map { it.first }.distinct() shouldContainAll expected.toList()
        sent.forEach { (subject, payload) -> EventSchemaAssert.assertValid(subject, payload) }
    }

    @Test
    fun `the triage and message events match the catalogue`() {
        recorder.triageItemCreated(actor, firm, id(), "email")
        recorder.triageItemCreated(null, firm, id(), "portal")
        recorder.triageItemChanged(actor, TriageFacts(firm, id(), "assigned", id().toString(), id()))
        recorder.triageItemChanged(null, TriageFacts(firm, id(), "snoozed", null, null))
        recorder.messageReceived(null, message)
        recorder.messageReceived(actor, message.copy(clientId = null))
        recorder.replySent(actor, message, actor)
        recorder.replySent(null, message.copy(clientId = null, channel = "chat"), actor)
        assertAllValid(
            ConversationEvents.TRIAGE_ITEM_CREATED,
            ConversationEvents.TRIAGE_ITEM_CHANGED,
            ConversationEvents.MESSAGE_RECEIVED,
            ConversationEvents.REPLY_SENT,
        )
    }

    @Test
    fun `the live chat events match the catalogue`() {
        liveChat.messageSent(actor, message.copy(channel = "chat"))
        liveChat.chatRead(actor, ChatReadFacts(firm, id(), id(), "member", now))
        liveChat.chatRead(null, ChatReadFacts(firm, id(), id(), "contact", now))
        assertAllValid(ConversationEvents.MESSAGE_SENT, ConversationEvents.CHAT_READ)
    }

    @Test
    fun `the feedback rating matches the catalogue`() {
        val feedback = Feedback(id(), firm, id(), id().toString(), FeedbackKinds.JOB, id(), id().toString(), now, score = 4, ratedAt = now)
        recorder.feedbackRated(actor, FeedbackFacts(feedback, 4), now)
        recorder.feedbackRated(actor, FeedbackFacts(feedback.copy(memberSub = null), 5), now)
        assertAllValid(ConversationEvents.FEEDBACK_RATED)
    }

    @Test
    fun `the notify and create-task commands match the catalogue`() {
        recorder.notifyRequested(
            actor,
            NotifyCommand(firm, "conversation.mention", listOf(id().toString()), mapOf("threadId" to id().toString()), "member"),
        )
        recorder.notifyRequested(
            actor,
            NotifyCommand(firm, "conversation.chat_message", listOf(id().toString()), mapOf("threadId" to id().toString()), "contact"),
        )
        recorder.notifyRequested(
            actor,
            NotifyCommand(firm, "conversation.client_message", listOf(id().toString()), mapOf("threadId" to id().toString()), "member"),
        )
        sent
            .filter { it.first == "notify.requested" }
            .map { json.readTree(it.second)["recipientAudience"].asText() } shouldBe listOf("member", "contact", "member")
        val ref = "conversation:triage-item:${id()}"
        recorder.taskRequested(actor, TaskCommand(firm, id(), ref, id(), id(), id(), LocalDate.of(2027, 2, 1), true))
        recorder.taskRequested(null, TaskCommand(firm, id(), ref, null, null, null, null, false))
        assertAllValid("notify.requested", WorkEvents.CREATE_TASK)
    }

    @Test
    fun `a payload that breaks the contract is refused`() {
        EventSchemaAssert.problems("conversation.chat.read.v1", """{"eventId":"nope"}""").isNotEmpty() shouldBe true
        EventSchemaAssert.problems("conversation.nothing", "{}").single() shouldBe "conversation.nothing is not a channel of the catalogue"
    }
}
