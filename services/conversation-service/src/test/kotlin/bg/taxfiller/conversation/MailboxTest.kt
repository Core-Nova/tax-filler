package bg.taxfiller.conversation

import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldMatch
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test

/** Mailboxes: create with the inbound address shown once, permissions, If-Match, moves, history and delete. */
class MailboxTest : ConversationTestBase() {
    @Test
    fun `a partner connects a mailbox, sees its inbound address once, and a retry makes nothing new`() {
        val firm = newFirm()
        val partner = partner(firm)
        val body = mapOf("address" to "Office@Example.test", "kind" to "shared", "method" to "forwarding")
        val key = someone()
        val created = create("mailboxes", partner, body, key)
        created.status shouldBe 201
        created.etag shouldBe "\"1\""
        created.body!!["status"]["key"].asText() shouldBe "setup"
        created.body!!["data"]["address"].asText() shouldBe "office@example.test"
        val shown = created.body!!["data"]["inboundAddress"].asText()
        shown shouldMatch Regex("^in\\+[A-Za-z0-9_-]{43}@inbound\\.taxfiller\\.localhost$")
        created.body!!["actions"].map { it["key"].asText() } shouldContainExactly listOf("test", "edit", "delete")

        val read = get("mailboxes/${created.id}", partner)
        read.body!!["data"]["inboundAddress"].asText() shouldMatch Regex("^in\\+\\*{4}[A-Za-z0-9_-]{4}@.*")
        read.body!!["data"]["inboundAddress"].asText() shouldNotContain shown.substringAfter("in+").take(20)

        val again = create("mailboxes", partner, body, key)
        again.status shouldBe 201
        again.id shouldBe created.id
        again.body!!["data"]["inboundAddress"].asText() shouldContain "****"
        get("mailboxes", partner).body!!["items"].size() shouldBe 1
        get("mailboxes?kind=personal", partner).body!!["items"].size() shouldBe 0
        get("mailboxes", partner).body!!["counts"]["setup"].asInt() shouldBe 1
    }

    @Test
    fun `only a role holding firm manage changes mailboxes, members with mail read see them`() {
        val firm = newFirm()
        val partner = partner(firm)
        val accountant = accountant(firm)
        val readOnly = member(firm, "read-only")
        val body = mapOf("address" to "tax@example.test", "kind" to "shared", "method" to "forwarding")
        create("mailboxes", accountant, body).code shouldBe "partner_only"
        val (mailbox, _) = newMailbox(partner)
        get("mailboxes/${mailbox.id}", accountant).status shouldBe 200
        get("mailboxes/${mailbox.id}", accountant).body!!["actions"].size() shouldBe 0
        patch("mailboxes/${mailbox.id}", accountant, mailbox.ifMatch(), mapOf("method" to "microsoft365")).code shouldBe
            "partner_only"
        get("mailboxes/${mailbox.id}", readOnly).code shouldBe "permission_missing"
        get("mailboxes/${mailbox.id}", partner(newFirm())).status shouldBe 404
    }

    @Test
    fun `addresses are unique in the firm and a personal mailbox names its owner`() {
        val firm = newFirm()
        val partner = partner(firm)
        newMailbox(partner, "shared@example.test")
        val twice = create("mailboxes", partner, mapOf("address" to "SHARED@example.test", "kind" to "shared", "method" to "forwarding"))
        twice.status shouldBe 409
        twice.code shouldBe "duplicate"
        newMailbox(partner(newFirm()), "shared@example.test")
        val personal = create("mailboxes", partner, mapOf("address" to "me@example.test", "kind" to "personal", "method" to "microsoft365"))
        personal.status shouldBe 400
        personal.body!!["errors"][0]["field"].asText() shouldBe "ownerId"
        create("mailboxes", partner, mapOf("address" to "not-an-address", "kind" to "shared", "method" to "forwarding")).status shouldBe 400
    }

    @Test
    fun `edits need the version read, and the address is fixed once the mailbox is live`() {
        val partner = partner(newFirm())
        val (mailbox, token) = newMailbox(partner)
        val path = "mailboxes/${mailbox.id}"
        patch(path, partner, null, mapOf("method" to "microsoft365")).status shouldBe 428
        val edited = patch(path, partner, mailbox.ifMatch(), mapOf("method" to "microsoft365", "inboundAddress" to "x@example.test"))
        edited.status shouldBe 200
        edited.version shouldBe 2
        edited.body!!["data"]["inboundAddress"].asText() shouldContain "****"
        val stale = patch(path, partner, mailbox.ifMatch(), mapOf("method" to "forwarding"))
        stale.status shouldBe 409
        stale.code shouldBe "record_changed"
        stale.body!!["currentVersion"].asInt() shouldBe 2

        val testing = move(path, partner, edited.ifMatch(), "testing")
        testing.body!!["status"]["key"].asText() shouldBe "testing"
        move(path, partner, testing.ifMatch(), "paused").code shouldBe "transition_not_allowed"
        inbound(token, mail()).status shouldBe 202
        val live = get(path, partner)
        live.body!!["status"]["key"].asText() shouldBe "live"
        live.body!!["data"]["lastReceivedAt"].isTextual shouldBe true
        patch(path, partner, live.ifMatch(), mapOf("address" to "new@example.test")).body!!["errors"][0]["code"].asText() shouldBe
            "immutable"
        val paused = move(path, partner, live.ifMatch(), "paused")
        paused.body!!["status"]["key"].asText() shouldBe "paused"
        move(path, partner, paused.ifMatch(), "live").body!!["status"]["key"].asText() shouldBe "live"

        val history = get("$path/history", partner).body!!["items"]
        history.map { it["kind"].asText() } shouldContain "edited"
        history.map { if (it.has("to")) it["to"].asText() else "-" } shouldContainExactly
            listOf("live", "paused", "live", "testing", "-", "-")
        history.first { it["kind"].asText() == "edited" }["changes"].map { it.asText() } shouldContainExactly listOf("method")
        history.toString() shouldNotContain "example.test"
        history.first { it.path("to").asText() == "live" && it.path("from").asText() == "testing" }["actorId"].asText() shouldBe "system"
    }

    @Test
    fun `deleting a mailbox revokes its inbound token`() {
        val partner = partner(newFirm())
        val (mailbox, token) = newMailbox(partner)
        delete("mailboxes/${mailbox.id}", partner, "\"9\"").code shouldBe "record_changed"
        delete("mailboxes/${mailbox.id}", partner, mailbox.ifMatch()).status shouldBe 204
        get("mailboxes/${mailbox.id}", partner).status shouldBe 404
        inbound(token, mail()).status shouldBe 404
        get("mailboxes/${mailbox.id}/history", partner).status shouldBe 404
    }
}
