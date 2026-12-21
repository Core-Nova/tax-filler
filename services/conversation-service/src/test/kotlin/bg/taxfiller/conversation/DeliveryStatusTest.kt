package bg.taxfiller.conversation

import bg.taxfiller.conversation.crypto.HmacInboundSignature
import bg.taxfiller.conversation.service.DeliveryPorts
import bg.taxfiller.conversation.service.DeliveryStatusService
import bg.taxfiller.conversation.service.FirmTransactions
import bg.taxfiller.conversation.service.MailDeliveryMoves
import com.fasterxml.jackson.databind.JsonNode
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.test.web.servlet.post
import java.time.Clock
import java.time.Instant
import java.util.HexFormat
import java.util.UUID

/** The provider's delivery-event secret in the tests (made up; not the inbound one). */
const val DELIVERY_SECRET = "test-delivery-secret-not-real"
const val DELIVERY_ON = "taxfiller.conversation.delivery.signing-secret=$DELIVERY_SECRET"
const val OPENS_ON = "taxfiller.conversation.delivery.accept-opened=true"

/**
 * AX08: provider delivery events and inbound replies move the firm's sent mail (flag `firm.mail` on). The webhook's
 * signature, size and time; unknown ids; each event type; repeats; events out of order; the hard-bounce triage item;
 * `replied` from inbound threading; tenant isolation; nothing personal in the logs. Synthetic data only: made-up
 * addresses on example.test, random UUIDs, made-up secrets. Shares [FirmMailTest]'s application (same properties and
 * fakes), so it opens no extra database pool.
 */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, MAIL_ON, SWEEP_OFF, SECRET_ON, SCHEDULE_OFF, DELIVERY_ON, OPENS_ON])
@Import(FirmMailFakes::class)
@ExtendWith(OutputCaptureExtension::class)
class DeliveryStatusTest : ConversationTestBase() {
    @Autowired lateinit var transactions: FirmTransactions

    @Autowired lateinit var ports: DeliveryPorts

    @Autowired lateinit var moves: MailDeliveryMoves

    @Autowired lateinit var clock: Clock

    /** A firm with a live mailbox whose accountant sent one mail: the accountant, the mailbox, the mail and its Message-ID. */
    private class Sent(
        val who: Member,
        val mailbox: Answer,
        val mail: Answer,
        val messageId: String,
    )

    private fun sent(
        firm: String = newFirm(),
        extra: Map<String, Any?> = emptyMap(),
        mailbox: Answer? = null,
    ): Sent {
        val accountant = accountant(firm)
        val box = mailbox ?: liveMailbox(partner(firm))
        val draft = create("mail", accountant, mailBody(box) + extra)
        draft.status shouldBe 201
        val mail = postAt("mail/${draft.id}/send", accountant, draft.ifMatch(), emptyMap<String, Any>())
        mail.status shouldBe 200
        return Sent(accountant, box, mail, mailServer.withId(draft.id).single().messageId)
    }

    private fun mailBody(mailbox: Answer): Map<String, Any?> =
        mapOf(
            "clientId" to someone(),
            "mailboxId" to mailbox.id,
            "to" to listOf("recipient-x@example.test"),
            "subject" to "Example-delivery-subject",
            "body" to "Example delivery body",
        )

    private fun event(
        messageId: String,
        type: String,
        bounceClass: String? = null,
        eventId: String = "evt-${someone()}",
        at: Instant = TEST_NOW,
    ): Map<String, Any?> =
        mapOf("eventId" to eventId, "messageId" to messageId, "type" to type, "occurredAt" to at.toString(), "bounceClass" to bounceClass)

    private fun signed(
        bytes: ByteArray,
        timestamp: String = TEST_NOW.toString(),
        secret: String = DELIVERY_SECRET,
        signature: String? = null,
    ): MockHttpServletResponse {
        val sig = signature ?: HexFormat.of().formatHex(HmacInboundSignature.sign(secret, timestamp, bytes))
        return mvc
            .post("/v1/inbound/delivery-events") {
                header("X-Signature", sig)
                header("X-Timestamp", timestamp)
                contentType = MediaType.APPLICATION_JSON
                content = bytes
            }.andReturn()
            .response
    }

    private fun deliver(vararg events: Map<String, Any?>): Int = signed(json.writeValueAsBytes(mapOf("events" to events.toList()))).status

    private fun mailOf(s: Sent): Answer = get("mail/${s.mail.id}", s.who)

    private fun statusOf(s: Sent): String = mailOf(s).body!!["status"]["key"].asText()

    private fun bounceItems(s: Sent): List<JsonNode> =
        get("triage-items?mailbox=${s.mailbox.id}", s.who).body!!["items"].filter { it["data"].path("mailId").asText() == s.mail.id }

    @Test
    fun `only a call signed with the delivery secret at a time near ours is taken`() {
        val s = sent()
        val body = json.writeValueAsBytes(mapOf("events" to listOf(event(s.messageId, "opened"))))
        signed(body, secret = INBOUND_SECRET).status shouldBe 401
        signed(body, signature = "ab".repeat(32)).status shouldBe 401
        signed(body, signature = "not-hex").status shouldBe 401
        signed(body, timestamp = TEST_NOW.minusSeconds(600).toString()).status shouldBe 401
        signed(body, timestamp = "yesterday").status shouldBe 401
        val other = json.writeValueAsBytes(mapOf("events" to listOf(event(s.messageId, "delivered"))))
        val sig = HexFormat.of().formatHex(HmacInboundSignature.sign(DELIVERY_SECRET, TEST_NOW.toString(), body))
        signed(other, signature = sig).status shouldBe 401
        statusOf(s) shouldBe "sent"
        signed(body).status shouldBe 202
        statusOf(s) shouldBe "opened"
    }

    @Test
    fun `a replayed call, an oversized body and a body that is not our payload change nothing`() {
        val s = sent()
        val body = json.writeValueAsBytes(mapOf("events" to listOf(event(s.messageId, "bounced", "soft"))))
        signed(body).status shouldBe 202
        val bounced = mailOf(s)
        signed(body).status shouldBe 202
        mailOf(s).version shouldBe bounced.version
        historyMoves("mail/${s.mail.id}", s.who) shouldContainExactly listOf("bounced", "sent", "send_check", "-")

        signed(ByteArray(65_537) { ' '.code.toByte() }).status shouldBe 413
        read(signed("""{"events":[{"eventId":"e","messageId":"m","type":"bounced","occurredAt":"$TEST_NOW"}]}""".toByteArray()))
            .body!!["errors"][0]["field"]
            .asText() shouldBe "events[0].bounceClass"
        read(signed("""{"events":[{"eventId":"e","messageId":"m","type":"clicked","occurredAt":"$TEST_NOW"}]}""".toByteArray()))
            .status shouldBe 400
        read(signed("""{"events":[]}""".toByteArray())).status shouldBe 400
        read(signed("not json".toByteArray())).status shouldBe 400
    }

    @Test
    fun `an unknown message id answers as a known one and makes nothing`() {
        val s = sent()
        val unknown = signed(json.writeValueAsBytes(mapOf("events" to listOf(event("<${someone()}@mail.taxfiller.localhost>", "opened")))))
        val known = signed(json.writeValueAsBytes(mapOf("events" to listOf(event(s.messageId, "opened")))))
        unknown.status shouldBe known.status
        unknown.contentAsString shouldBe known.contentAsString
        unknown.status shouldBe 202
        statusOf(s) shouldBe "opened"
    }

    @Test
    fun `each event type moves or stamps the locked sent mail, and only status, time and class are kept`() {
        val delivered = sent()
        deliver(event(delivered.messageId, "delivered", at = TEST_NOW.plusSeconds(5))) shouldBe 202
        val d = mailOf(delivered)
        d.body!!["status"]["key"].asText() shouldBe "sent"
        d.body!!["lock"]["reason"].asText() shouldBe "mail_sent"
        d.body!!["data"]["deliveredAt"].asText() shouldBe TEST_NOW.plusSeconds(5).toString()

        val opened = sent()
        deliver(event(opened.messageId, "opened", at = TEST_NOW.plusSeconds(7))) shouldBe 202
        mailOf(opened).body!!["data"]["openedAt"].asText() shouldBe TEST_NOW.plusSeconds(7).toString()
        statusOf(opened) shouldBe "opened"
        historyMoves("mail/${opened.mail.id}", opened.who)[0] shouldBe "opened"
        get("mail/${opened.mail.id}/history", opened.who).body!!["items"][0]["actorId"].asText() shouldBe "system"

        val soft = sent()
        deliver(event(soft.messageId, "bounced", "blocked")) shouldBe 202
        val b = mailOf(soft)
        b.body!!["status"]["key"].asText() shouldBe "bounced"
        b.body!!["data"]["bounceClass"].asText() shouldBe "blocked"
        b.body!!["data"]["bouncedAt"].asText() shouldBe TEST_NOW.toString()
        bounceItems(soft).size shouldBe 0
        val stored =
            inFirm(soft.who.firm) {
                jdbc
                    .sql("select data::text from mail where id = ?")
                    .param(UUID.fromString(soft.mail.id))
                    .query(String::class.java)
                    .single()
            }
        stored shouldNotContain "recipient-x"
        stored shouldNotContain "Example-delivery-subject"
    }

    @Test
    fun `a hard bounce makes one triage item for the firm, ids only, and nothing is resent`() {
        val s = sent()
        val first = "evt-${someone()}"
        deliver(event(s.messageId, "bounced", "hard", first)) shouldBe 202
        deliver(event(s.messageId, "bounced", "hard", first)) shouldBe 202
        deliver(event(s.messageId, "bounced", "hard")) shouldBe 202
        val items = bounceItems(s)
        items.size shouldBe 1
        val item = items.single()
        item["status"]["key"].asText() shouldBe "new"
        item["data"]["mailboxId"].asText() shouldBe s.mailbox.id
        item["data"]["clientId"].asText() shouldBe s.mail.body!!["data"]["clientId"].asText()
        item["data"].has("subject") shouldBe false
        item["data"].has("fromAddress") shouldBe false
        val events = outboxWhere("conversation.triage.item_created.v1", "itemId", item["id"].asText())
        events.size shouldBe 1
        events.single()["channel"].asText() shouldBe "email"
        mailServer.withId(s.mail.id).size shouldBe 1
        statusOf(s) shouldBe "bounced"
    }

    @Test
    fun `events out of order never undo a later state`() {
        val bouncedFirst = sent()
        deliver(event(bouncedFirst.messageId, "bounced", "soft")) shouldBe 202
        deliver(event(bouncedFirst.messageId, "delivered")) shouldBe 202
        deliver(event(bouncedFirst.messageId, "opened")) shouldBe 202
        statusOf(bouncedFirst) shouldBe "bounced"
        mailOf(bouncedFirst).body!!["data"].has("deliveredAt") shouldBe false

        val openedFirst = sent()
        deliver(event(openedFirst.messageId, "opened")) shouldBe 202
        deliver(event(openedFirst.messageId, "delivered")) shouldBe 202
        statusOf(openedFirst) shouldBe "opened"
        mailOf(openedFirst).body!!["data"]["deliveredAt"].isTextual shouldBe true
        deliver(event(openedFirst.messageId, "bounced", "hard")) shouldBe 202
        statusOf(openedFirst) shouldBe "bounced"

        val repliedFirst = sent()
        inbound(tokenOf(repliedFirst), mail(extra = mapOf("inReplyTo" to repliedFirst.messageId))).status shouldBe 202
        statusOf(repliedFirst) shouldBe "replied"
        deliver(event(repliedFirst.messageId, "bounced", "hard"), event(repliedFirst.messageId, "opened")) shouldBe 202
        statusOf(repliedFirst) shouldBe "replied"
        bounceItems(repliedFirst).size shouldBe 0

        val twice = sent()
        deliver(event(twice.messageId, "delivered", at = TEST_NOW.plusSeconds(1))) shouldBe 202
        deliver(event(twice.messageId, "delivered", at = TEST_NOW.plusSeconds(9))) shouldBe 202
        mailOf(twice).body!!["data"]["deliveredAt"].asText() shouldBe TEST_NOW.plusSeconds(1).toString()
    }

    @Test
    fun `a resent mail starts over and its own events apply`() {
        val s = sent()
        deliver(event(s.messageId, "bounced", "soft")) shouldBe 202
        val bounced = mailOf(s)
        val again = move("mail/${s.mail.id}", s.who, bounced.ifMatch(), "sent")
        again.body!!["status"]["key"].asText() shouldBe "sent"
        again.body!!["data"].has("bounceClass") shouldBe false
        again.body!!["data"].has("bouncedAt") shouldBe false
        mailServer.withId(s.mail.id).size shouldBe 2
        deliver(event(s.messageId, "delivered")) shouldBe 202
        mailOf(s).body!!["data"]["deliveredAt"].isTextual shouldBe true
    }

    /** The inbound token of [s]'s mailbox: a new one, since the token is shown once; the same firm's second mailbox. */
    private fun tokenOf(s: Sent): String = newMailbox(partner(s.who.firm)).second

    @Test
    fun `an inbound answer marks the sent mail replied once, by its headers or by its thread`() {
        val byHeader = sent()
        val token = tokenOf(byHeader)
        inbound(token, mail(extra = mapOf("inReplyTo" to byHeader.messageId))).status shouldBe 202
        statusOf(byHeader) shouldBe "replied"
        inbound(token, mail(extra = mapOf("inReplyTo" to byHeader.messageId))).status shouldBe 202
        historyMoves("mail/${byHeader.mail.id}", byHeader.who).count { it == "replied" } shouldBe 1

        // a reply in a thread; the client then writes in that thread answering its own first message
        val firm = newFirm()
        val partner = partner(firm)
        val (mailbox, boxToken) = newMailbox(partner)
        val firstId = "<${someone()}@mail.example.test>"
        inbound(boxToken, mail(firstId)).status shouldBe 202
        val item = get("triage-items?mailbox=${mailbox.id}", partner).body!!["items"][0]
        val client = someone()
        postAt("triage-items/${item["id"].asText()}/file", partner, "\"${item["version"].asInt()}\"", mapOf("clientId" to client))
            .status shouldBe 200
        val threadId = item["data"]["threadId"].asText()
        val live = get("mailboxes/${mailbox.id}", partner)
        val inThread = sent(firm, mapOf("clientId" to client, "threadId" to threadId), live)
        inbound(boxToken, mail(extra = mapOf("inReplyTo" to firstId))).status shouldBe 202
        statusOf(inThread) shouldBe "replied"
    }

    @Test
    fun `an event can never touch another firm's mail`() {
        val a = sent()
        val b = sent()
        deliver(event(a.messageId, "bounced", "hard")) shouldBe 202
        statusOf(a) shouldBe "bounced"
        statusOf(b) shouldBe "sent"
        bounceItems(b).size shouldBe 0
        val rows = { firm: String? ->
            inFirm(firm) { jdbc.sql("select count(*) from outbound_message").query(Int::class.java).single() }
        }
        rows(a.who.firm) shouldBe 1
        rows(newFirm()) shouldBe 0
        rows(null) shouldBe 0
        get("mail/${a.mail.id}", b.who).status shouldBe 404
    }

    @Test
    fun `opens are ignored while the service is told not to take them`() {
        val s = sent()
        val strict = DeliveryStatusService(transactions, ports, moves, false, clock)
        val body = json.writeValueAsBytes(mapOf("events" to listOf(event(s.messageId, "opened"))))
        val signature = HexFormat.of().formatHex(HmacInboundSignature.sign(DELIVERY_SECRET, TEST_NOW.toString(), body))
        strict.receive(signature, TEST_NOW.toString(), body)
        statusOf(s) shouldBe "sent"
    }

    @Test
    fun `nothing personal or secret reaches the logs`(output: CapturedOutput) {
        val s = sent()
        deliver(event(s.messageId, "delivered"), event(s.messageId, "bounced", "hard")) shouldBe 202
        signed("{}".toByteArray(), secret = "wrong").status shouldBe 401
        inbound(tokenOf(s), mail(extra = mapOf("inReplyTo" to s.messageId))).status shouldBe 202
        listOf("recipient-x@example.test", "Example-delivery-subject", "Example delivery body", DELIVERY_SECRET).forEach {
            output.all shouldNotContain it
        }
    }
}
