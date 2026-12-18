package bg.taxfiller.conversation

import bg.taxfiller.conversation.service.SnoozeSweepService
import bg.taxfiller.messaging.ConversationEvents
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.post
import org.springframework.test.web.servlet.put
import java.time.Instant
import java.util.UUID

/**
 * The firm inbox tools (AF37, flag `firm.inbox_tools`): waiting on the client, assignment to active members only, the
 * first-reply time with the overdue flag and list, the snooze sweep, and internal notes that never reach the client.
 */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, INBOX_ON, SWEEP_OFF, SECRET_ON, SCHEDULE_OFF])
@AutoConfigureMockMvc
@Import(TestBeans::class)
class InboxToolsTest : ConversationTestBase() {
    @Autowired lateinit var sweep: SnoozeSweepService

    private fun command(
        item: Answer,
        who: Member,
        name: String,
        body: Map<String, Any?> = emptyMap(),
    ): Answer =
        read(
            mvc
                .post("/v1/triage-items/${item.id}/$name") {
                    header("Authorization", "Bearer ${who.token}")
                    header("If-Match", item.ifMatch())
                    contentType = MediaType.APPLICATION_JSON
                    content = json.writeValueAsString(body)
                }.andReturn()
                .response,
        )

    private fun settings(
        who: Member,
        hours: Int?,
    ): Answer =
        read(
            mvc
                .put("/v1/inbox/settings") {
                    header("Authorization", "Bearer ${who.token}")
                    contentType = MediaType.APPLICATION_JSON
                    content = json.writeValueAsString(mapOf("firstReplyHours" to hours))
                }.andReturn()
                .response,
        )

    private fun ageBy(
        firm: String,
        id: String,
        hours: Long,
    ) = inFirm(firm) {
        jdbc
            .sql("update triage_item set created_at = created_at - make_interval(hours => ?) where id = ?")
            .params(hours.toInt(), UUID.fromString(id))
            .update()
    }

    @Test
    fun `an item waits on the client, comes back by assign, and wait offers its action`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val item = newItem(accountant)
        item.body!!["actions"].map { it["key"].asText() } shouldContain "wait"
        val waiting = command(item, accountant, "wait")
        waiting.status shouldBe 200
        waiting.body!!["status"]["key"].asText() shouldBe "waiting"
        get("triage-items?status=waiting", accountant).body!!["items"].size() shouldBe 1
        command(waiting, accountant, "wait").code shouldBe "transition_not_allowed"
        joined(accountant)
        val back = command(waiting, accountant, "assign", mapOf("assigneeId" to accountant.sub))
        back.body!!["status"]["key"].asText() shouldBe "assigned"
        outboxWhere(ConversationEvents.TRIAGE_ITEM_CHANGED, "itemId", item.id).map { it["status"].asText() } shouldContainExactly
            listOf("waiting", "assigned")
    }

    @Test
    fun `assignment to someone who is not an active member of the firm is refused`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val colleague = accountant(firm)
        val item = newItem(accountant)
        val refused = command(item, accountant, "assign", mapOf("assigneeId" to colleague.sub))
        refused.status shouldBe 400
        refused.body!!["errors"][0]["field"].asText() shouldBe "input.assigneeId"
        refused.body!!["errors"][0]["code"].asText() shouldBe "not_a_member"
        joined(colleague)
        command(item, accountant, "assign", mapOf("assigneeId" to colleague.sub)).status shouldBe 200
        get("triage-items?assignee=${colleague.sub}", accountant).body!!["items"].size() shouldBe 1
    }

    @Test
    fun `the first-reply time makes an unanswered item overdue when read, and a member's reply stops the clock`() {
        val firm = newFirm()
        val partner = partner(firm)
        val accountant = accountant(firm)
        settings(accountant, 4).status shouldBe 403
        settings(partner, 0).status shouldBe 400
        settings(partner, 4).body!!["firstReplyHours"].asInt() shouldBe 4
        get("inbox/settings", accountant).body!!["firstReplyHours"].asInt() shouldBe 4
        val late = newItem(accountant)
        val fresh = newItem(accountant)
        late.body!!["data"]["overdue"].asBoolean() shouldBe false
        ageBy(firm, late.id, 5)
        val read = get("triage-items/${late.id}", accountant).body!!["data"]
        read["overdue"].asBoolean() shouldBe true
        read.has("firstReplyDueAt") shouldBe true
        val overdue = get("triage-items?overdue=true", accountant).body!!["items"].map { it["id"].asText() }
        overdue shouldContainExactly listOf(late.id)
        get("triage-items/${fresh.id}", accountant).body!!["data"]["overdue"].asBoolean() shouldBe false

        val waiting = command(get("triage-items/${late.id}", accountant), accountant, "wait")
        waiting.body!!["data"]["overdue"].asBoolean() shouldBe false
        get("triage-items?overdue=true", accountant).body!!["items"].size() shouldBe 0
    }

    @Test
    fun `a member's reply in the thread records the first reply and ends the overdue state`() {
        val firm = newFirm()
        val partner = partner(firm)
        val accountant = accountant(firm)
        settings(partner, 1).status shouldBe 200
        val item = newItem(accountant)
        val client = someone()
        val filed = command(item, accountant, "file", mapOf("clientId" to client))
        filed.status shouldBe 200
        ageBy(firm, item.id, 3)
        get("triage-items/${item.id}", accountant).body!!["data"]["overdue"].asBoolean() shouldBe true
        val thread = filed.body!!["data"]["threadId"].asText()
        create("messages", accountant, mapOf("threadId" to thread, "body" to "Example reply text")).status shouldBe 201
        val after = get("triage-items/${item.id}", accountant).body!!["data"]
        after.has("firstReplyAt") shouldBe true
        after["overdue"].asBoolean() shouldBe false
        get("triage-items?overdue=true", accountant).body!!["items"].size() shouldBe 0
    }

    @Test
    fun `the snooze sweep wakes an item once and a second pass changes nothing`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val item = newItem(accountant)
        val snoozed = command(item, accountant, "snooze", mapOf("until" to Instant.now().plusSeconds(3600).toString()))
        snoozed.status shouldBe 200
        get("triage-items?status=snoozed", accountant).body!!["items"].size() shouldBe 1
        inFirm(firm) {
            jdbc
                .sql("update triage_item set data = jsonb_set(data, '{snoozedUntil}', to_jsonb(?::text)) where id = ?")
                .params(Instant.now().minusSeconds(5).toString(), UUID.fromString(item.id))
                .update()
        }
        sweep.runOnce(100)
        val woke = get("triage-items/${item.id}", accountant)
        woke.body!!["status"]["key"].asText() shouldBe "new"
        sweep.runOnce(100)
        get("triage-items/${item.id}", accountant).version shouldBe woke.version
    }

    @Test
    fun `an internal note on an item is never in the client's chat, never in an event and never open to a contact`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val client = someone()
        val item = newItem(accountant)
        val filed = command(item, accountant, "file", mapOf("clientId" to client))
        val thread = filed.body!!["data"]["threadId"].asText()
        val note = "Internal note: example only, do not tell the client"
        val written =
            create(
                "comments",
                accountant,
                mapOf(
                    "record" to "conversation:triage-item:${item.id}",
                    "body" to note,
                    "mentions" to emptyList<String>(),
                ),
            )
        written.status shouldBe 201
        get("comments?record=conversation:triage-item:${item.id}", accountant).body!!["items"].size() shouldBe 1

        val contact = contact(firm, client)
        get("messages?client=$client", contact).body!!["items"].toString() shouldNotContain "Internal note"
        get("messages?thread=$thread", accountant).body!!["items"].toString() shouldNotContain "Internal note"
        (get("comments?record=conversation:triage-item:${item.id}", contact).status in setOf(403, 404)) shouldBe true
        val events =
            jdbc
                .sql("select payload::text from outbox_event")
                .query(String::class.java)
                .list()
        events.none { it.contains("Internal note") } shouldBe true
    }
}
