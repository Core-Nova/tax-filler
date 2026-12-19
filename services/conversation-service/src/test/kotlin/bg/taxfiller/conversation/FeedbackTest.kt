package bg.taxfiller.conversation

import bg.taxfiller.conversation.event.WorkEventsListener
import bg.taxfiller.messaging.ConversationEvents
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.JobStatusChanged
import bg.taxfiller.messaging.WorkEvents
import io.kotest.matchers.shouldBe
import io.kotest.matchers.shouldNotBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.put
import java.sql.Timestamp
import java.time.temporal.ChronoUnit
import java.util.UUID

/** AF43: a rating after a filed job or a firm reply, one prompt a day, 7 days to change it, the comment sealed, ids and score in events. */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, FEEDBACK_ON, SWEEP_OFF, SECRET_ON, SCHEDULE_OFF])
@AutoConfigureMockMvc
@Import(TestBeans::class)
class FeedbackTest : ConversationTestBase() {
    @Autowired lateinit var workEvents: WorkEventsListener

    private fun filed(
        firm: String,
        client: String,
        preparer: String? = null,
        job: UUID = UUID.randomUUID(),
        to: String = "filed",
    ): UUID {
        val event =
            JobStatusChanged(
                UUID.randomUUID(),
                TEST_NOW,
                UUID.fromString(firm),
                null,
                job,
                UUID.fromString(client),
                "ready_to_file",
                to,
                emptyList(),
                preparer,
            )
        workEvents.onJobStatusChanged(Event(WorkEvents.JOB_STATUS_CHANGED, json.writeValueAsBytes(event), event.eventId.toString(), 1))
        return job
    }

    private fun prompt(who: Member) = get("feedback/prompt", who)

    private fun rate(
        who: Member,
        id: String,
        score: Int?,
        comment: String? = null,
    ): Answer =
        read(
            mvc
                .put("/v1/feedback/$id") {
                    header("Authorization", "Bearer ${who.token}")
                    contentType = MediaType.APPLICATION_JSON
                    content = json.writeValueAsString(mapOf("score" to score, "comment" to comment))
                }.andReturn()
                .response,
        )

    private fun chat(
        who: Member,
        client: String,
    ) = create("messages", who, mapOf("clientId" to client, "body" to "Example reply text"))

    private fun count(firm: String): Int = inFirm(firm) { jdbc.sql("select count(*) from feedback").query(Int::class.java).single() }

    @Test
    fun `a filed job asks each contact of its client group once, and the contact rates it with a sealed comment`() {
        val firm = newFirm()
        val client = someone()
        val preparer = accountant(firm)
        val first = contact(firm, client)
        val second = contact(firm, client)
        contact(firm, someone())
        val job = filed(firm, client, preparer.sub)
        filed(firm, client, preparer.sub, job)
        filed(firm, client, preparer.sub, UUID.randomUUID(), to = "review")
        count(firm) shouldBe 2

        val asked = prompt(first).body!!["pending"]
        asked["kind"].asText() shouldBe "job"
        asked["subjectId"].asText() shouldBe job.toString()
        asked["clientId"].asText() shouldBe client
        asked.has("score") shouldBe false
        prompt(second).body!!["pending"]["id"].asText() shouldNotBe asked["id"].asText()

        val rated = rate(first, asked["id"].asText(), 4, "Example comment, thank you")
        rated.status shouldBe 200
        rated.body!!["score"].asInt() shouldBe 4
        rated.body!!["comment"].asText() shouldBe "Example comment, thank you"
        rated.body!!.has("changeableUntil") shouldBe true

        val events = outboxWhere(ConversationEvents.FEEDBACK_RATED, "firmId", firm)
        events.size shouldBe 1
        events[0]["score"].asInt() shouldBe 4
        events[0]["memberId"].asText() shouldBe preparer.sub
        events[0]["kind"].asText() shouldBe "job"
        events[0]["clientId"].asText() shouldBe client
        events[0]["actorId"].asText() shouldBe first.sub
        events[0].toString() shouldNotContain "Example comment"
        inFirm(firm) {
            jdbc.sql("select payload from sealed_content where record_type = 'feedback'").query(String::class.java).list()
        }.single() shouldNotContain "Example comment"

        val again = prompt(first).body!!
        again["pending"].isNull shouldBe true
        again["recent"]["score"].asInt() shouldBe 4
        again["recent"]["comment"].asText() shouldBe "Example comment, thank you"
    }

    @Test
    fun `a rating changes for 7 days, a changed score is announced again and a changed comment alone is not`() {
        val firm = newFirm()
        val client = someone()
        val me = contact(firm, client)
        filed(firm, client)
        val id = prompt(me).body!!["pending"]["id"].asText()
        rate(me, id, 2).status shouldBe 200
        rate(me, id, 5, "Example later comment").body!!["score"].asInt() shouldBe 5
        rate(me, id, 5, "Example other comment").status shouldBe 200
        rate(me, id, 5).body!!.has("comment") shouldBe false
        outboxWhere(ConversationEvents.FEEDBACK_RATED, "firmId", firm).map { it["score"].asInt() } shouldBe listOf(2, 5)

        inFirm(firm) { jdbc.sql("update feedback set rated_at = ?").param(Timestamp.from(TEST_NOW.minus(8, ChronoUnit.DAYS))).update() }
        rate(me, id, 1).code shouldBe "feedback_closed"
        prompt(me).body!!["recent"].isNull shouldBe true
        outboxWhere(ConversationEvents.FEEDBACK_RATED, "firmId", firm).size shouldBe 2
    }

    @Test
    fun `a contact is shown at most one prompt a day, the next unanswered one comes the day after`() {
        val firm = newFirm()
        val client = someone()
        val me = contact(firm, client)
        val older = filed(firm, client)
        inFirm(
            firm,
        ) { jdbc.sql("update feedback set requested_at = ?").param(Timestamp.from(TEST_NOW.minus(2, ChronoUnit.HOURS))).update() }
        val newer = filed(firm, client)

        val shown = prompt(me).body!!["pending"]
        shown["subjectId"].asText() shouldBe newer.toString()
        prompt(me).body!!["pending"]["id"].asText() shouldBe shown["id"].asText()
        rate(me, shown["id"].asText(), 5).status shouldBe 200
        prompt(me).body!!["pending"].isNull shouldBe true

        inFirm(firm) { jdbc.sql("update feedback_prompt_day set day = day - 1").update() }
        prompt(me).body!!["pending"]["subjectId"].asText() shouldBe older.toString()
        inFirm(firm) {
            jdbc
                .sql(
                    "update feedback set requested_at = ? where score is null",
                ).param(Timestamp.from(TEST_NOW.minus(15, ChronoUnit.DAYS)))
                .update()
        }
        inFirm(firm) { jdbc.sql("update feedback_prompt_day set day = day - 1").update() }
        prompt(me).body!!["pending"].isNull shouldBe true
    }

    @Test
    fun `a firm member's chat reply asks the contacts, and a second reply within a day asks nobody who has not answered`() {
        val firm = newFirm()
        val client = someone()
        val accountant = accountant(firm)
        val me = contact(firm, client)
        chat(accountant, client).status shouldBe 201
        val first = prompt(me).body!!["pending"]
        first["kind"].asText() shouldBe "message"
        chat(accountant, client).status shouldBe 201
        count(firm) shouldBe 1
        rate(me, first["id"].asText(), 3).status shouldBe 200
        chat(accountant, client).status shouldBe 201
        count(firm) shouldBe 2
        outboxWhere(ConversationEvents.FEEDBACK_RATED, "firmId", firm).single()["memberId"].asText() shouldBe accountant.sub
        chat(me, client).status shouldBe 201
        count(firm) shouldBe 2
    }

    @Test
    fun `only the contact the request is for rates it, with a score of 1 to 5 and a short comment`() {
        val firm = newFirm()
        val client = someone()
        val me = contact(firm, client)
        val other = contact(firm, client)
        val stranger = contact(newFirm(), client)
        filed(firm, client)
        val id = prompt(me).body!!["pending"]["id"].asText()

        rate(other, id, 5).status shouldBe 404
        rate(stranger, id, 5).status shouldBe 404
        rate(accountant(firm), id, 5).code shouldBe "permission_missing"
        get("feedback/prompt", accountant(firm)).code shouldBe "permission_missing"
        rate(me, id, 0).status shouldBe 400
        rate(me, id, 6).status shouldBe 400
        rate(me, id, null).status shouldBe 400
        rate(me, id, 5, "x".repeat(501)).status shouldBe 400
        rate(me, UUID.randomUUID().toString(), 5).status shouldBe 404
        prompt(stranger).body!!["pending"].isNull shouldBe true
        outboxWhere(ConversationEvents.FEEDBACK_RATED, "firmId", firm).size shouldBe 0
        rate(me, id, 5, "x".repeat(500)).status shouldBe 200
    }
}
