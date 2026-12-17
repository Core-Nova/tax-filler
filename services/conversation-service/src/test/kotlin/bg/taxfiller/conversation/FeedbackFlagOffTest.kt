package bg.taxfiller.conversation

import bg.taxfiller.conversation.event.WorkEventsListener
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.JobStatusChanged
import bg.taxfiller.messaging.WorkEvents
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.time.Instant
import java.util.UUID

/** AF43: with `firm.feedback` off (the default) no request is made and its routes answer 404, though `firm.conversation` is on. */
class FeedbackFlagOffTest : ConversationTestBase() {
    @Autowired lateinit var workEvents: WorkEventsListener

    @Test
    fun `nobody is asked and the routes answer 404`() {
        val firm = newFirm()
        val client = someone()
        val me = contact(firm, client)
        val event =
            JobStatusChanged(
                UUID.randomUUID(),
                Instant.now(),
                UUID.fromString(firm),
                null,
                UUID.randomUUID(),
                UUID.fromString(client),
                "ready_to_file",
                "filed",
                emptyList(),
            )
        workEvents.onJobStatusChanged(Event(WorkEvents.JOB_STATUS_CHANGED, json.writeValueAsBytes(event), event.eventId.toString(), 1))
        create("messages", accountant(firm), mapOf("clientId" to client, "body" to "Example reply text")).status shouldBe 201
        inFirm(firm) { jdbc.sql("select count(*) from feedback").query(Int::class.java).single() } shouldBe 0
        get("feedback/prompt", me).status shouldBe 404
    }
}
