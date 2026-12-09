package bg.taxfiller.conversation

import bg.taxfiller.conversation.service.SnoozeSweepService
import io.kotest.matchers.collections.shouldContainAll
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.post
import java.time.Instant
import java.time.temporal.ChronoUnit
import java.util.UUID

/** Triage items: the commands, their guards and history, bulk, search by sender, and who may see a filed item. */
class TriageTest : ConversationTestBase() {
    @Autowired lateinit var sweep: SnoozeSweepService

    private fun command(
        item: Answer,
        who: Member,
        name: String,
        body: Map<String, Any?>,
        ifMatch: String? = item.ifMatch(),
    ): Answer =
        read(
            mvc
                .post("/v1/triage-items/${item.id}/$name") {
                    header("Authorization", "Bearer ${who.token}")
                    if (ifMatch != null) header("If-Match", ifMatch)
                    contentType = MediaType.APPLICATION_JSON
                    content = json.writeValueAsString(body)
                }.andReturn()
                .response,
        )

    @Test
    fun `inbound mail makes a new item with its subject and sender opened for the reader only`() {
        val accountant = accountant(newFirm())
        val item = newItem(accountant)
        item.body!!["status"]["key"].asText() shouldBe "new"
        val data = item.body!!["data"]
        data["subject"].asText() shouldBe "Example subject"
        data["fromAddress"].asText() shouldBe "anna@example.test"
        data["priority"].asText() shouldBe "normal"
        data.has("senderIndex") shouldBe false
        item.body!!["actions"].map { it["key"].asText() } shouldContainExactly listOf("assign", "snooze", "done", "file", "priority")
        item.body!!["actions"].map { it["kind"].asText() }.toSet() shouldBe setOf("command")
        val stored =
            inFirm(accountant.firm) {
                jdbc
                    .sql(
                        "select data::text from triage_item where id = ?",
                    ).param(UUID.fromString(item.id))
                    .query(String::class.java)
                    .single()
            }
        stored.contains("Example subject") shouldBe false
        stored.contains("anna@example.test") shouldBe false
    }

    @Test
    fun `assign, snooze, done and reopen follow the item's moves at the version read`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val reception = member(firm, "reception")
        val item = newItem(accountant)
        command(item, accountant, "assign", mapOf("assigneeId" to accountant.sub), null).status shouldBe 428
        val assigned = command(item, reception, "assign", mapOf("assigneeId" to accountant.sub))
        assigned.status shouldBe 200
        assigned.body!!["status"]["key"].asText() shouldBe "assigned"
        assigned.body!!["data"]["assigneeId"].asText() shouldBe accountant.sub
        command(item, accountant, "done", mapOf("resolution" to "replied")).code shouldBe "record_changed"
        command(
            assigned,
            accountant,
            "snooze",
            mapOf("until" to Instant.now().minusSeconds(60).toString()),
        ).body!!["errors"][0]["code"].asText() shouldBe
            "not_in_future"
        val snoozed = command(assigned, accountant, "snooze", mapOf("until" to Instant.now().plus(1, ChronoUnit.HOURS).toString()))
        snoozed.body!!["status"]["key"].asText() shouldBe "snoozed"
        val done = command(snoozed, accountant, "done", mapOf("resolution" to "archived"))
        done.body!!["status"]["key"].asText() shouldBe "done"
        done.body!!["data"]["resolution"].asText() shouldBe "archived"
        done.body!!["data"].has("snoozedUntil") shouldBe false
        command(done, accountant, "snooze", mapOf("until" to Instant.now().plusSeconds(600).toString())).code shouldBe
            "transition_not_allowed"
        command(done, accountant, "done", mapOf("resolution" to "replied")).code shouldBe "transition_not_allowed"
        val reopened = command(done, accountant, "assign", mapOf("assigneeId" to reception.sub))
        reopened.body!!["status"]["key"].asText() shouldBe "assigned"
        reopened.body!!["data"].has("resolution") shouldBe false
        command(reopened, accountant, "done", mapOf("resolution" to "maybe")).status shouldBe 400

        val history = get("triage-items/${item.id}/history", accountant).body!!["items"]
        history.map { if (it.has("to")) it["to"].asText() else "-" } shouldContainExactly
            listOf("assigned", "done", "snoozed", "assigned", "-")
        history[0]["changes"].map { it.asText() } shouldContainAll listOf("assigneeId", "resolution")
        history.toString().contains("Example subject") shouldBe false
    }

    @Test
    fun `the sweep wakes a snoozed item when its time has come`() {
        val accountant = accountant(newFirm())
        val item = newItem(accountant)
        val assigned = command(item, accountant, "assign", mapOf("assigneeId" to accountant.sub))
        val snoozed = command(assigned, accountant, "snooze", mapOf("until" to Instant.now().plusSeconds(3600).toString()))
        sweep.runOnce(100)
        get("triage-items/${item.id}", accountant).body!!["status"]["key"].asText() shouldBe "snoozed"
        inFirm(accountant.firm) {
            jdbc
                .sql("update triage_item set data = jsonb_set(data, '{snoozedUntil}', to_jsonb(?::text)) where id = ?")
                .params(Instant.now().minusSeconds(5).toString(), UUID.fromString(snoozed.id))
                .update()
        }
        (sweep.runOnce(100) >= 1) shouldBe true
        val woke = get("triage-items/${item.id}", accountant)
        woke.body!!["status"]["key"].asText() shouldBe "assigned"
        woke.body!!["data"].has("snoozedUntil") shouldBe false
        get("triage-items/${item.id}/history", accountant).body!!["items"][0]["actorId"].asText() shouldBe "system"
    }

    @Test
    fun `filing tags the item and its thread, and a restricted client's item is hidden from the unassigned`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val other = accountant(firm)
        val item = newItem(accountant)
        val client = someone()
        val entity = someone()
        val hidden = someone()
        restrict(firm, hidden, other.sub)
        command(item, accountant, "file", mapOf("clientId" to hidden)).body!!["errors"][0]["field"].asText() shouldBe "input.clientId"
        val filed = command(item, accountant, "file", mapOf("clientId" to client, "entityId" to entity, "saveAttachments" to true))
        filed.status shouldBe 200
        filed.body!!["status"]["key"].asText() shouldBe "new"
        filed.body!!["data"]["clientId"].asText() shouldBe client
        filed.body!!["data"]["entityId"].asText() shouldBe entity
        val thread = filed.body!!["data"]["threadId"].asText()
        val threadClient =
            inFirm(firm) {
                jdbc
                    .sql(
                        "select client_id::text from thread where id = ?",
                    ).param(UUID.fromString(thread))
                    .query(String::class.java)
                    .single()
            }
        threadClient shouldBe client
        get("triage-items?client=$client", accountant).body!!["items"].size() shouldBe 1
        get("triage-items?entity=$entity", accountant).body!!["items"].size() shouldBe 1

        restrict(firm, client, accountant.sub)
        get("triage-items/${item.id}", accountant).status shouldBe 200
        get("triage-items/${item.id}", other).status shouldBe 404
        command(filed, other, "priority", mapOf("priority" to "urgent")).status shouldBe 404
        get("triage-items?client=$client", other).body!!["items"].size() shouldBe 0
        get("triage-items/${item.id}", partner(firm)).status shouldBe 200
    }

    @Test
    fun `priority is a field change, refused to roles without triage manage, and other firms never see the item`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val item = newItem(accountant)
        command(item, member(firm, "read-only"), "priority", mapOf("priority" to "urgent")).code shouldBe "permission_missing"
        val urgent = command(item, accountant, "priority", mapOf("priority" to "urgent"))
        urgent.status shouldBe 200
        urgent.version shouldBe 2
        urgent.body!!["data"]["priority"].asText() shouldBe "urgent"
        command(urgent, accountant, "priority", mapOf("priority" to "urgent")).version shouldBe 2
        get("triage-items/${item.id}/history", accountant).body!!["items"][0]["changes"].map { it.asText() } shouldContainExactly
            listOf("priority")
        val stranger = accountant(newFirm())
        get("triage-items/${item.id}", stranger).status shouldBe 404
        command(urgent, stranger, "assign", mapOf("assigneeId" to stranger.sub)).status shouldBe 404
        get("triage-items/${item.id}/history", stranger).status shouldBe 404
    }

    @Test
    fun `bulk runs one action per item and reports each id, and q finds a sender by address`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val first = newItem(accountant)
        val second = newItem(accountant)
        val missing = someone()
        val result =
            post(
                "triage-items/bulk",
                accountant,
                mapOf(
                    "ids" to listOf(first.id, second.id, missing),
                    "action" to "assign",
                    "input" to mapOf("assigneeId" to accountant.sub),
                ),
            )
        result.status shouldBe 200
        result.body!!["results"].map { it["ok"].asBoolean() } shouldContainExactly listOf(true, true, false)
        result.body!!["results"][2]["code"].asText() shouldBe "not_found"
        get("triage-items?status=assigned&assignee=${accountant.sub}", accountant).body!!["items"].size() shouldBe 2
        post(
            "triage-items/bulk",
            accountant,
            mapOf("ids" to listOf(first.id), "action" to "file", "input" to mapOf<String, Any>()),
        ).status shouldBe
            400
        val done =
            post(
                "triage-items/bulk",
                accountant,
                mapOf(
                    "ids" to listOf(first.id),
                    "action" to "done",
                    "input" to mapOf("resolution" to "task"),
                ),
            )
        done.body!!["results"][0]["ok"].asBoolean() shouldBe true
        post(
            "triage-items/bulk",
            member(firm, "read-only"),
            mapOf(
                "ids" to listOf(second.id),
                "action" to "done",
                "input" to mapOf("resolution" to "task"),
            ),
        ).code shouldBe "permission_missing"

        get("triage-items?q=ANNA@example.test", accountant).body!!["items"].size() shouldBe 2
        get("triage-items?q=boris@example.test", accountant).body!!["items"].size() shouldBe 0
        get("triage-items?sort=bogus", accountant).status shouldBe 400
        get("triage-items?limit=0", accountant).status shouldBe 400
    }
}
