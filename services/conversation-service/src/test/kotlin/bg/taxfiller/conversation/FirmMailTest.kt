package bg.taxfiller.conversation

import bg.taxfiller.conversation.crypto.HmacInboundSignature
import bg.taxfiller.conversation.model.AttachmentFiler
import bg.taxfiller.conversation.model.AttachmentStoreUnavailableException
import bg.taxfiller.conversation.model.AttachmentTarget
import bg.taxfiller.conversation.model.ContactDirectory
import bg.taxfiller.conversation.model.DnsLookup
import bg.taxfiller.conversation.model.InboundMailSource
import bg.taxfiller.conversation.model.MailAttachment
import bg.taxfiller.conversation.model.RawMail
import bg.taxfiller.conversation.model.SenderMatch
import bg.taxfiller.conversation.service.FirmMailEnvelope
import bg.taxfiller.conversation.service.InboundMailPoller
import bg.taxfiller.conversation.service.RawMailIngestion
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldNotContain
import io.kotest.matchers.string.shouldStartWith
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Primary
import org.springframework.http.MediaType
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.test.web.servlet.post
import org.springframework.test.web.servlet.put
import java.time.Instant
import java.util.Base64
import java.util.HexFormat
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.ConcurrentLinkedQueue

/** The service's flag and the firm mail flag on (AF14). */
const val MAIL_ON = "taxfiller.conversation.flags.enabled=firm.conversation,firm.mail"

/** Contacts practice would match: [add] registers an address for a client (and entity); anything else is unknown. */
class FakeContactDirectory : ContactDirectory {
    private val known = ConcurrentHashMap<String, SenderMatch>()

    fun add(
        firm: String,
        address: String,
        clientId: String,
        entityId: String? = null,
    ) {
        known["$firm|$address"] = SenderMatch(UUID.fromString(clientId), UUID.randomUUID(), entityId?.let(UUID::fromString))
    }

    override fun match(
        firmId: UUID,
        address: String,
    ): SenderMatch? = known["$firmId|$address"]
}

/** document-service as the tests see it: files kept by idempotency key (a repeat answers the same id); [down] is an outage. */
class FakeAttachmentFiler : AttachmentFiler {
    val filed = ConcurrentHashMap<String, Pair<AttachmentTarget, UUID>>()
    val calls = ConcurrentLinkedQueue<AttachmentTarget>()

    @Volatile var down = false

    /** AF14a: the files moved to a client group, by document id; [placeFails] is a document-service that cannot take the move now. */
    val placed = ConcurrentHashMap<UUID, Pair<UUID, UUID?>>()

    @Volatile var placeFails = false

    override fun place(
        firmId: UUID,
        documentId: UUID,
        clientId: UUID,
        entityId: UUID?,
    ): Boolean {
        if (placeFails) return false
        placed[documentId] = clientId to entityId
        return true
    }

    override fun file(
        target: AttachmentTarget,
        attachment: MailAttachment,
    ): UUID {
        if (down) throw AttachmentStoreUnavailableException()
        calls += target
        return filed.computeIfAbsent(target.idempotencyKey) { target to UUID.randomUUID() }.second
    }
}

/** DNS answers the tests set per name. */
class FakeDns : DnsLookup {
    val txt = ConcurrentHashMap<String, List<String>>()
    val cname = ConcurrentHashMap<String, List<String>>()

    override fun txt(name: String): List<String> = txt[name].orEmpty()

    override fun cname(name: String): List<String> = cname[name].orEmpty()
}

/** Raw mail waiting at a made-up source; [acked] are the ids the poller removed. */
class FakeSource : InboundMailSource {
    val waiting = ConcurrentLinkedQueue<RawMail>()
    val acked = ConcurrentLinkedQueue<String>()

    override fun fetch(limit: Int): List<RawMail> = waiting.take(limit)

    override fun ack(sourceIds: List<String>) {
        acked += sourceIds
        waiting.removeIf { it.sourceId in sourceIds }
    }
}

@TestConfiguration
class FirmMailFakes {
    @Bean
    @Primary
    fun fakeContactDirectory(): FakeContactDirectory = FakeContactDirectory()

    @Bean
    @Primary
    fun fakeAttachmentFiler(): FakeAttachmentFiler = FakeAttachmentFiler()

    @Bean
    @Primary
    fun fakeDns(): FakeDns = FakeDns()
}

/**
 * AF14 (flag `firm.mail` on): the firm's address and custom domain, raw mail in (routing, threading, idempotency,
 * sender matching, attachments) and replies out (headers). Synthetic data only: made-up addresses on example.test.
 */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, MAIL_ON, SWEEP_OFF, SECRET_ON, SCHEDULE_OFF])
@org.springframework.context.annotation.Import(FirmMailFakes::class)
class FirmMailTest : ConversationTestBase() {
    @Autowired lateinit var contacts: FakeContactDirectory

    @Autowired lateinit var filer: FakeAttachmentFiler

    @Autowired lateinit var dns: FakeDns

    @Autowired lateinit var ingestion: RawMailIngestion

    private val domain = "mail.taxfiller.localhost"

    @BeforeEach
    fun up() {
        filer.down = false
        filer.placeFails = false
        filer.placed.clear()
    }

    private fun slug(): String = "firm-" + someone().take(8)

    /** A partner sets the firm address on a new mailbox; answers the partner, the local part and the mailbox. */
    private fun firmWithAddress(): Triple<Member, String, Answer> {
        val partner = partner(newFirm())
        val (mailbox, _) = newMailbox(partner)
        val local = slug()
        val saved = put(partner, mapOf("localPart" to local, "displayName" to "Example Firm", "mailboxId" to mailbox.id))
        saved.status shouldBe 200
        return Triple(partner, local, mailbox)
    }

    private fun put(
        who: Member,
        body: Map<String, Any?>,
    ): Answer =
        read(
            mvc
                .put("/v1/mail-settings") {
                    header("Authorization", "Bearer ${who.token}")
                    contentType = MediaType.APPLICATION_JSON
                    content = json.writeValueAsString(body)
                }.andReturn()
                .response,
        )

    private fun rawMail(
        to: String,
        from: String = "client-${someone().take(6)}@example.test",
        messageId: String = "<${someone()}@example.test>",
        headers: String = "",
        attachment: Boolean = false,
    ): String {
        val head = "From: $from\r\nTo: $to\r\nSubject: Example subject\r\nMessage-ID: $messageId\r\n$headers"
        if (!attachment) return head + "Content-Type: text/plain; charset=UTF-8\r\n\r\nExample body\r\n"
        val pdf = Base64.getEncoder().encodeToString("%PDF-1.4 example".toByteArray())
        return head +
            "MIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary=\"b\"\r\n\r\n--b\r\nContent-Type: text/plain\r\n\r\n" +
            "Example body\r\n--b\r\nContent-Type: application/pdf\r\nContent-Disposition: attachment; filename=\"example.pdf\"\r\n" +
            "Content-Transfer-Encoding: base64\r\n\r\n$pdf\r\n--b--\r\n"
    }

    private fun raw(
        message: String,
        timestamp: String = Instant.now().toString(),
        secret: String = INBOUND_SECRET,
    ): MockHttpServletResponse {
        val bytes = message.toByteArray()
        val signed = HexFormat.of().formatHex(HmacInboundSignature.sign(secret, timestamp, bytes))
        return mvc
            .post("/v1/inbound/raw") {
                header("X-Signature", signed)
                header("X-Timestamp", timestamp)
                contentType = MediaType.parseMediaType("message/rfc822")
                content = bytes
            }.andReturn()
            .response
    }

    private fun items(
        who: Member,
        mailbox: Answer,
    ) = get("triage-items?mailbox=${mailbox.id}", who).body!!["items"]

    @Test
    fun `the firm address is set by a partner, read by members and unique across firms`() {
        val (partner, local, mailbox) = firmWithAddress()
        val read = get("mail-settings", accountant(partner.firm))
        read.status shouldBe 200
        read.body!!["configured"].asBoolean() shouldBe true
        read.body!!["address"].asText() shouldBe "$local@$domain"
        read.body!!["fromAddress"].asText() shouldBe "$local@$domain"
        read.body!!["mailboxId"].asText() shouldBe mailbox.id
        read.body!!["domainStatus"].asText() shouldBe "none"
        put(accountant(partner.firm), mapOf("localPart" to slug(), "displayName" to "X")).status shouldBe 403
        val other = partner(newFirm())
        get("mail-settings", other).body!!["configured"].asBoolean() shouldBe false
        put(other, mapOf("localPart" to local, "displayName" to "Other")).status shouldBe 409
        put(other, mapOf("localPart" to slug(), "displayName" to "Other", "mailboxId" to mailbox.id))
            .body!!["errors"][0]["field"]
            .asText() shouldBe "mailboxId"
        put(other, mapOf("localPart" to "Not Valid!", "displayName" to "Other")).status shouldBe 400
    }

    @Test
    fun `a custom domain shows its records and is verified by DNS`() {
        val (partner, local, mailbox) = firmWithAddress()
        val custom = "firm-${someone().take(6)}.example.test"
        val pending =
            put(
                partner,
                mapOf(
                    "localPart" to local,
                    "displayName" to "Example Firm",
                    "mailboxId" to mailbox.id,
                    "customDomain" to custom,
                    "customLocalPart" to "office",
                ),
            )
        pending.body!!["domainStatus"].asText() shouldBe "pending"
        val records = pending.body!!["records"]
        records.map { it["purpose"].asText() } shouldContainExactly listOf("spf", "dkim", "dmarc")
        post("mail-settings/verify", partner, emptyMap<String, Any>()).body!!["domainStatus"].asText() shouldBe "failed"
        dns.txt[custom] = listOf("v=spf1 include:spf.mail.taxfiller.localhost ~all")
        dns.cname[records[1]["name"].asText()] = listOf(records[1]["value"].asText() + ".")
        dns.txt["_dmarc.$custom"] = listOf("v=DMARC1; p=none")
        val verified = post("mail-settings/verify", partner, emptyMap<String, Any>())
        verified.body!!["domainStatus"].asText() shouldBe "verified"
        verified.body!!["fromAddress"].asText() shouldBe "office@$custom"
        verified.body!!["records"].all { it["found"].asBoolean() } shouldBe true
        post("mail-settings/verify", accountant(partner.firm), emptyMap<String, Any>()).status shouldBe 403
        // mail to the verified domain reaches the firm
        raw(rawMail("office@$custom")).status shouldBe 202
        items(partner, mailbox).size() shouldBe 1
    }

    @Test
    fun `raw mail is signed, routed to the firm address and taken once`() {
        val (partner, local, mailbox) = firmWithAddress()
        val message = rawMail("$local@$domain")
        raw(message, secret = "wrong-secret").status shouldBe 401
        raw(rawMail("nobody-${someone().take(6)}@$domain")).status shouldBe 404
        raw(message).status shouldBe 202
        raw(message).status shouldBe 202
        val list = items(partner, mailbox)
        list.size() shouldBe 1
        list[0]["data"].has("clientId") shouldBe false
        list[0]["data"]["subject"].asText() shouldBe "Example subject"
        get("mailboxes/${mailbox.id}", partner).body!!["status"]["key"].asText() shouldBe "live"
        val plain = jdbc.sql("select count(*) from mail_header where header_id like '%Example%'").query(Int::class.java).single()
        plain shouldBe 0
    }

    @Test
    fun `a known sender files the thread and its attachment to the client`() {
        val (partner, local, mailbox) = firmWithAddress()
        val client = someone()
        val entity = someone()
        contacts.add(partner.firm, "known@example.test", client, entity)
        raw(rawMail("$local@$domain", from = "Known@Example.test", attachment = true)).status shouldBe 202
        val item = items(partner, mailbox)[0]
        item["data"]["clientId"].asText() shouldBe client
        item["data"]["attachmentCount"].asInt() shouldBe 1
        val threadId = item["data"]["threadId"].asText()
        val messages = get("messages?thread=$threadId", partner).body!!["items"]
        val attachment = messages[0]["data"]["attachments"][0]
        attachment["mimeType"].asText() shouldBe "application/pdf"
        val target = filer.calls.last()
        target.clientId.toString() shouldBe client
        target.entityId.toString() shouldBe entity
        attachment["documentId"].asText() shouldBe filer.filed[target.idempotencyKey]!!.second.toString()
    }

    @Test
    fun `an unknown sender's attachment is filed without a client and follows the thread when it is filed`() {
        val (partner, local, mailbox) = firmWithAddress()
        raw(rawMail("$local@$domain", from = "stranger@example.test", attachment = true)).status shouldBe 202
        val item = items(partner, mailbox)[0]
        val target = filer.calls.last()
        target.clientId shouldBe null
        target.entityId shouldBe null
        val documentId =
            item["data"]["threadId"].asText().let {
                get("messages?thread=$it", partner).body!!["items"][0]["data"]["attachments"][0]["documentId"].asText()
            }
        documentId shouldBe filer.filed[target.idempotencyKey]!!.second.toString()
        filer.placed.isEmpty() shouldBe true
        val client = someone()
        val entity = someone()
        postAt(
            "triage-items/${item["id"].asText()}/file",
            partner,
            "\"${item["version"].asInt()}\"",
            mapOf(
                "clientId" to client,
                "entityId" to entity,
            ),
        ).status shouldBe
            200
        filer.placed[UUID.fromString(documentId)] shouldBe (UUID.fromString(client) to UUID.fromString(entity))
        val thread = get("threads/${item["data"]["threadId"].asText()}", partner).body!!
        thread["data"].has("attachmentsPending") shouldBe false
    }

    @Test
    fun `an attachment that could not follow the thread is counted and filing again moves it`() {
        val (partner, local, mailbox) = firmWithAddress()
        raw(rawMail("$local@$domain", from = "stranger@example.test", attachment = true)).status shouldBe 202
        val item = items(partner, mailbox)[0]
        val client = someone()
        filer.placeFails = true
        val first =
            postAt("triage-items/${item["id"].asText()}/file", partner, "\"${item["version"].asInt()}\"", mapOf("clientId" to client))
        first.status shouldBe 200
        val threadPath = "threads/${item["data"]["threadId"].asText()}"
        get(threadPath, partner).body!!["data"]["attachmentsPending"].asInt() shouldBe 1
        filer.placed.isEmpty() shouldBe true
        filer.placeFails = false
        postAt("triage-items/${item["id"].asText()}/file", partner, first.ifMatch(), mapOf("clientId" to client)).status shouldBe 200
        filer.placed.size shouldBe 1
        get(threadPath, partner).body!!["data"].has("attachmentsPending") shouldBe false
    }

    @Test
    fun `document-service down leaves the message for later and files nothing twice`() {
        val (partner, local, mailbox) = firmWithAddress()
        val message = rawMail("$local@$domain", attachment = true)
        filer.down = true
        raw(message).status shouldBe 503
        items(partner, mailbox).size() shouldBe 0
        filer.down = false
        val source = FakeSource()
        source.waiting += RawMail("m1", message.toByteArray())
        source.waiting += RawMail("m2", "not a mail".toByteArray())
        val result = InboundMailPoller(source, ingestion).pollOnce(10)
        result.counts["taken"] shouldBe 1
        source.acked.toList() shouldContainExactly listOf("m1", "m2")
        items(partner, mailbox).size() shouldBe 1
        val again = FakeSource().apply { waiting += RawMail("m3", message.toByteArray()) }
        InboundMailPoller(again, ingestion).pollOnce(10).counts["repeat"] shouldBe 1
    }

    @Test
    fun `a reply goes out from the firm address with thread headers, and the answer finds the thread`() {
        val (partner, local, mailbox) = firmWithAddress()
        val client = someone()
        contacts.add(partner.firm, "anna@example.test", client)
        val firstId = "<${someone()}@example.test>"
        raw(rawMail("$local@$domain", from = "anna@example.test", messageId = firstId)).status shouldBe 202
        val threadId = items(partner, mailbox)[0]["data"]["threadId"].asText()
        val reply =
            create(
                "mail",
                partner,
                mapOf(
                    "clientId" to client,
                    "mailboxId" to mailbox.id,
                    "threadId" to threadId,
                    "to" to listOf("anna@example.test"),
                    "subject" to "Example private subject",
                    "body" to "Example reply",
                ),
            )
        reply.status shouldBe 201
        postAt("mail/${reply.id}/send", partner, reply.ifMatch(), emptyMap<String, Any>()).status shouldBe 200
        val out = mailServer.withId(reply.id).single()
        out.from shouldBe "$local@$domain"
        out.fromName shouldBe "Example Firm"
        out.inReplyTo shouldBe firstId
        out.references shouldBe listOf(firstId)
        out.replyTo!! shouldStartWith "$local+r-"
        out.subject shouldBe FirmMailEnvelope.genericSubject("Example Firm", FirmMailEnvelope.refOf(UUID.fromString(threadId)))
        out.subject shouldNotContain "private"
        out.body shouldContain "Example reply"
        // the client answers our message: by In-Reply-To
        raw(rawMail("$local@$domain", from = "anna@example.test", headers = "In-Reply-To: ${out.messageId}\r\n")).status shouldBe 202
        // and to the reply address, with no headers at all
        raw(rawMail(out.replyTo!!, from = "other@example.test")).status shouldBe 202
        // and with only References
        raw(rawMail("$local@$domain", headers = "References: <none@example.test> $firstId\r\n")).status shouldBe 202
        get("threads/$threadId", partner).body!!["data"]["messageCount"].asInt() shouldBe 5
        val threads = items(partner, mailbox).map { it["data"]["threadId"].asText() }.toSet()
        threads shouldBe setOf(threadId)
    }

    @Test
    fun `a reply token of another firm or a made-up one leads nowhere`() {
        val (_, local, _) = firmWithAddress()
        val (_, otherLocal, _) = firmWithAddress()
        raw(rawMail("$local+r-${"0".repeat(24)}@$domain")).status shouldBe 404
        raw(rawMail("$otherLocal+r-zz@$domain")).status shouldBe 202 // a malformed tag is the plain address
    }

    @Test
    fun `row-level security keeps the settings to their firm`() {
        val (partner, _, _) = firmWithAddress()
        val count = { firm: String? ->
            inFirm(firm) { jdbc.sql("select count(*) from firm_mail_settings").query(Int::class.java).single() }
        }
        count(partner.firm) shouldBe 1
        count(newFirm()) shouldBe 0
        count(null) shouldBe 0
    }
}
