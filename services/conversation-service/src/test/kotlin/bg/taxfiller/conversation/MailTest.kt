package bg.taxfiller.conversation

import bg.taxfiller.conversation.service.MailSendService
import bg.taxfiller.messaging.ConversationEvents
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.time.Instant
import java.time.temporal.ChronoUnit
import java.util.UUID

/** The firm's e-mail: drafts, sending now and later, the `mail_sent` lock, provider moves, templates, replies and access. */
class MailTest : ConversationTestBase() {
    @Autowired lateinit var sending: MailSendService

    private fun draft(
        who: Member,
        mailbox: Answer?,
        clientId: String = someone(),
        extra: Map<String, Any?> = emptyMap(),
        key: String = someone(),
    ): Answer =
        create(
            "mail",
            who,
            mapOf(
                "clientId" to clientId,
                "mailboxId" to mailbox?.id,
                "to" to listOf("tania@example.test"),
                "cc" to listOf("boris@example.test"),
                "subject" to "Example-mail-subject",
                "body" to "Example mail body",
            ) + extra,
            key,
        )

    private fun send(
        mail: Answer,
        who: Member,
        sendAt: Instant? = null,
        ifMatch: String? = mail.ifMatch(),
    ): Answer =
        postAt(
            "mail/${mail.id}/send",
            who,
            ifMatch,
            if (sendAt ==
                null
            ) {
                emptyMap<String, Any>()
            } else {
                mapOf("sendAt" to sendAt.toString())
            },
        )

    private fun stored(
        firm: String,
        id: String,
    ): String =
        inFirm(firm) {
            jdbc
                .sql("select data::text from mail where id = ?")
                .param(UUID.fromString(id))
                .query(String::class.java)
                .single()
        }

    @Test
    fun `a member writes a draft with its personal fields sealed, and a retry makes nothing new`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val mailbox = liveMailbox(partner(firm))
        val key = someone()
        val serverFields = mapOf("authorId" to someone(), "sentAt" to TEST_NOW.toString())
        val client = someone()
        val created = draft(accountant, mailbox, client, serverFields, key)
        created.status shouldBe 201
        created.etag shouldBe "\"1\""
        val data = created.body!!["data"]
        created.body!!["status"]["key"].asText() shouldBe "draft"
        created.body!!["lock"].isNull shouldBe true
        created.body!!["actions"].map { it["key"].asText() } shouldContainExactly listOf("send", "edit", "delete")
        data["authorId"].asText() shouldBe accountant.sub
        data["subject"].asText() shouldBe "Example-mail-subject"
        data["to"][0].asText() shouldBe "tania@example.test"
        data.has("sentAt") shouldBe false
        data.has("subjectIndex") shouldBe false
        val text = stored(firm, created.id)
        text shouldNotContain "Example-mail-subject"
        text shouldNotContain "tania@example.test"
        text shouldNotContain "Example mail body"
        val again = draft(accountant, mailbox, client, serverFields, key)
        again.status shouldBe 201
        again.id shouldBe created.id
        get("mail", accountant).body!!["items"].size() shouldBe 1
        get("mail?q=example-MAIL-subject", accountant).body!!["items"].size() shouldBe 1
        get("mail?q=Example-mail", accountant).body!!["items"].size() shouldBe 0
        get("mail?assignee=${accountant.sub}&status=draft", accountant).body!!["counts"]["draft"].asInt() shouldBe 1
        get("mail/${created.id}/history", accountant).body!!.toString() shouldNotContain "example.test"
        mailServer.withId(created.id).shouldBeEmpty()
    }

    @Test
    fun `reading needs mail read, writing mail send, and another firm or a restricted client sees nothing`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val readOnly = member(firm, "read-only")
        val mail = draft(member(firm, "reception"), null)
        mail.status shouldBe 201
        get("mail/${mail.id}", readOnly).code shouldBe "permission_missing"
        draft(readOnly, null).code shouldBe "permission_missing"
        get("mail/${mail.id}", partner(newFirm())).status shouldBe 404
        get("mail", partner(newFirm())).body!!["items"].size() shouldBe 0

        val restricted = someone()
        val assigned = accountant(firm)
        restrict(firm, restricted, assigned.sub)
        val refused = draft(accountant, null, restricted)
        refused.status shouldBe 400
        refused.body!!["errors"][0]["field"].asText() shouldBe "clientId"
        refused.body!!["errors"][0]["code"].asText() shouldBe "not_found"
        val hidden = draft(assigned, null, restricted)
        hidden.status shouldBe 201
        get("mail/${hidden.id}", accountant).status shouldBe 404
        patch("mail/${hidden.id}", accountant, hidden.ifMatch(), mapOf("subject" to "x")).status shouldBe 404
        send(hidden, accountant).status shouldBe 404
        get("mail?client=$restricted", accountant).body!!["items"].size() shouldBe 0
        get("mail?client=$restricted", partner(firm)).body!!["items"].size() shouldBe 1
    }

    @Test
    fun `a draft changes at the version read, its client and template never, and is deleted while not sent`() {
        val accountant = accountant(newFirm())
        val mail = draft(accountant, null)
        val path = "mail/${mail.id}"
        patch(path, accountant, null, mapOf("subject" to "Other")).status shouldBe 428
        val edited = patch(path, accountant, mail.ifMatch(), mapOf("subject" to "Other-subject", "authorId" to someone()))
        edited.status shouldBe 200
        edited.version shouldBe 2
        edited.body!!["data"]["authorId"].asText() shouldBe accountant.sub
        patch(path, accountant, mail.ifMatch(), mapOf("subject" to "Again")).code shouldBe "record_changed"
        patch(path, accountant, edited.ifMatch(), mapOf("clientId" to someone())).body!!["errors"][0]["code"].asText() shouldBe "immutable"
        patch(path, accountant, edited.ifMatch(), mapOf("templateId" to someone())).body!!["errors"][0]["code"].asText() shouldBe
            "immutable"
        get("mail?q=other-subject", accountant).body!!["items"].size() shouldBe 1
        val history = get("$path/history", accountant).body!!["items"]
        history[0]["changes"].map { it.asText() } shouldContainExactly listOf("subject")
        history.toString() shouldNotContain "Other-subject"
        delete(path, accountant, edited.ifMatch()).status shouldBe 204
        get(path, accountant).status shouldBe 404
    }

    @Test
    fun `sending hands the mail to the server from the firm's mailbox and locks it with mail_sent`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val mailbox = liveMailbox(partner(firm), "desk@example.test")
        val mail = draft(accountant, mailbox)
        send(mail, accountant, ifMatch = null).status shouldBe 428
        send(mail, accountant, ifMatch = "\"7\"").code shouldBe "record_changed"
        send(mail, member(firm, "read-only")).code shouldBe "permission_missing"
        val sent = send(mail, accountant)
        sent.status shouldBe 200
        sent.body!!["status"]["key"].asText() shouldBe "sent"
        sent.body!!["lock"]["reason"].asText() shouldBe "mail_sent"
        sent.body!!["data"]["sentAt"].isTextual shouldBe true
        sent.body!!["actions"].map { it["key"].asText() } shouldContainExactly listOf("open", "reply", "bounce")
        val out = mailServer.withId(mail.id).single()
        out.from shouldBe "desk@example.test"
        out.to shouldContainExactly listOf("tania@example.test")
        out.cc shouldContainExactly listOf("boris@example.test")
        out.subject shouldBe "Example-mail-subject"
        out.body shouldBe "Example mail body"

        val path = "mail/${mail.id}"
        val locked = patch(path, accountant, sent.ifMatch(), mapOf("subject" to "Later"))
        locked.status shouldBe 409
        locked.code shouldBe "record_locked"
        locked.body!!["lockReason"].asText() shouldBe "mail_sent"
        delete(path, accountant, sent.ifMatch()).code shouldBe "record_locked"
        send(sent, accountant).code shouldBe "record_locked"
        mailServer.withId(mail.id).size shouldBe 1
        val line = get("$path/history", accountant).body!!["items"][0]
        line["kind"].asText() shouldBe "transition"
        line["to"].asText() shouldBe "sent"
        line["actorId"].asText() shouldBe accountant.sub
        line["changes"].map { it.asText() } shouldContainExactly listOf("sentAt")
    }

    @Test
    fun `the provider's moves go on while locked, and a bounced mail is sent again`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val mailbox = liveMailbox(partner(firm))
        val first = send(draft(accountant, mailbox), accountant)
        val path = "mail/${first.id}"
        move(path, accountant, first.ifMatch(), "draft").code shouldBe "transition_not_allowed"
        val opened = move(path, accountant, first.ifMatch(), "opened")
        opened.body!!["status"]["key"].asText() shouldBe "opened"
        move(path, accountant, first.ifMatch(), "replied").code shouldBe "record_changed"
        move(path, accountant, opened.ifMatch(), "replied").body!!["status"]["key"].asText() shouldBe "replied"

        val second = send(draft(accountant, mailbox), accountant)
        val bounced = move("mail/${second.id}", accountant, second.ifMatch(), "bounced")
        bounced.body!!["actions"].map { it["key"].asText() } shouldContainExactly listOf("resend")
        val again = move("mail/${second.id}", accountant, bounced.ifMatch(), "sent")
        again.body!!["status"]["key"].asText() shouldBe "sent"
        mailServer.withId(second.id).size shouldBe 2
        historyMoves("mail/${second.id}", accountant) shouldContainExactly listOf("sent", "bounced", "sent", "send_check", "-")
    }

    @Test
    fun `a mail is refused when it cannot go out, and nothing changes when the server is down`() {
        val firm = newFirm()
        val partner = partner(firm)
        val accountant = accountant(firm)
        val noMailbox = send(draft(accountant, null), accountant)
        noMailbox.status shouldBe 400
        noMailbox.body!!["errors"][0]["field"].asText() shouldBe "mailboxId"
        noMailbox.body!!["errors"][0]["code"].asText() shouldBe "required"
        val (setup, _) = newMailbox(partner)
        send(draft(accountant, setup), accountant).body!!["errors"][0]["code"].asText() shouldBe "not_live"
        draft(accountant, null, extra = mapOf("mailboxId" to someone())).body!!["errors"][0]["field"].asText() shouldBe "mailboxId"
        val mailbox = liveMailbox(partner)
        val unfilled = send(draft(accountant, mailbox, extra = mapOf("body" to "Please send {{documents}}")), accountant)
        unfilled.body!!["errors"][0]["field"].asText() shouldBe "body"
        unfilled.body!!["errors"][0]["code"].asText() shouldBe "placeholder_left"
        draft(accountant, mailbox, extra = mapOf("subject" to " ")).body!!["errors"][0]["field"].asText() shouldBe "subject"

        val mail = draft(accountant, mailbox)
        mailServer.failing = true
        try {
            val down = send(mail, accountant)
            down.status shouldBe 503
            down.code shouldBe "mail_unavailable"
        } finally {
            mailServer.failing = false
        }
        val after = get("mail/${mail.id}", accountant)
        after.version shouldBe 3
        after.body!!["status"]["key"].asText() shouldBe "draft"
        historyMoves("mail/${mail.id}", accountant) shouldContainExactly listOf("draft", "send_check", "-")
        send(mail, accountant, ifMatch = after.ifMatch()).status shouldBe 200
    }

    @Test
    fun `a mail sent later waits as scheduled and the sweep sends it, or returns it to draft when it cannot go`() {
        val firm = newFirm()
        val partner = partner(firm)
        val accountant = accountant(firm)
        val mailbox = liveMailbox(partner)
        val mail = draft(accountant, mailbox)
        send(mail, accountant, TEST_NOW.minusSeconds(5)).body!!["errors"][0]["code"].asText() shouldBe "not_in_future"
        val later = TEST_NOW.plus(1, ChronoUnit.HOURS)
        val scheduled = send(mail, accountant, later)
        scheduled.body!!["status"]["key"].asText() shouldBe "scheduled"
        scheduled.body!!["data"]["sendAt"].asText() shouldBe later.toString()
        scheduled.body!!["actions"].map { it["key"].asText() } shouldContainExactly listOf("send", "edit", "delete")
        val edited = patch("mail/${mail.id}", accountant, scheduled.ifMatch(), mapOf("body" to "Changed body"))
        edited.body!!["data"]["sendAt"].asText() shouldBe later.toString()
        sending.runSchedule(50)
        mailServer.withId(mail.id).shouldBeEmpty()

        dueNow(firm, mail.id)
        sending.runSchedule(50) shouldBe 1
        val sent = get("mail/${mail.id}", accountant)
        sent.body!!["status"]["key"].asText() shouldBe "sent"
        sent.body!!["data"].has("sendAt") shouldBe false
        mailServer.withId(mail.id).single().body shouldBe "Changed body"
        val line = get("mail/${mail.id}/history", accountant).body!!["items"][0]
        line["actorId"].asText() shouldBe "system"
        line["changes"].map { it.asText() } shouldContainExactly listOf("sendAt", "sentAt")

        val stuck = draft(accountant, mailbox)
        val waiting = send(stuck, accountant, later)
        move("mailboxes/${mailbox.id}", partner, mailbox.ifMatch(), "paused").status shouldBe 200
        dueNow(firm, stuck.id)
        sending.runSchedule(50) shouldBe 0
        val back = get("mail/${stuck.id}", accountant)
        back.body!!["status"]["key"].asText() shouldBe "draft"
        back.version shouldBe waiting.version + 1
        get("mail/${stuck.id}/history", accountant).body!!["items"][0]["note"].asText() shouldBe "not_sent: mailboxId not_live"
    }

    private fun dueNow(
        firm: String,
        id: String,
    ) {
        inFirm(firm) {
            jdbc
                .sql("update mail set data = jsonb_set(data, '{sendAt}', to_jsonb(?::text)) where id = ?")
                .params(TEST_NOW.minusSeconds(1).toString(), UUID.fromString(id))
                .update()
        }
    }

    @Test
    fun `a mail from a live template takes its text with the client's names filled, and keeps what is left for the author`() {
        val firm = newFirm()
        val partner = partner(firm)
        val accountant = accountant(firm)
        val client = someone()
        val entity = someone()
        clientNames.name(client, "Example Family")
        clientNames.name(entity, "Example Ltd")
        val template =
            create(
                "templates",
                partner,
                mapOf(
                    "kind" to "template",
                    "name" to "Reminder",
                    "subject" to "Documents for {{entity}}",
                    "body" to "Hello {{client}}, please send {{documents}}.",
                ),
            )
        val base = mapOf("clientId" to client, "entityId" to entity, "templateId" to template.id, "to" to listOf("tania@example.test"))
        val notLive = create("mail", accountant, base)
        notLive.body!!["errors"][0]["field"].asText() shouldBe "templateId"
        notLive.body!!["errors"][0]["code"].asText() shouldBe "not_live"
        move("templates/${template.id}", partner, template.ifMatch(), "live").status shouldBe 200
        val mail = create("mail", accountant, base + ("mailboxId" to liveMailbox(partner).id))
        mail.status shouldBe 201
        mail.body!!["data"]["subject"].asText() shouldBe "Documents for Example Ltd"
        mail.body!!["data"]["body"].asText() shouldBe "Hello Example Family, please send {{documents}}."
        send(mail, accountant).body!!["errors"][0]["code"].asText() shouldBe "placeholder_left"
        val own = create("mail", accountant, base + ("body" to "My own text"))
        own.body!!["data"]["body"].asText() shouldBe "My own text"
        own.body!!["data"]["subject"].asText() shouldBe "Documents for Example Ltd"
        get("templates/${template.id}", accountant).body!!["data"]["body"].asText() shouldBe "Hello {{client}}, please send {{documents}}."
    }

    @Test
    fun `a reply to a filed thread lands in it as a sent e-mail message`() {
        val firm = newFirm()
        val partner = partner(firm)
        val accountant = accountant(firm)
        val mailbox = liveMailbox(partner)
        val item = newItem(accountant)
        val client = someone()
        postAt("triage-items/${item.id}/file", accountant, item.ifMatch(), mapOf("clientId" to client)).status shouldBe 200
        val threadId = item.body!!["data"]["threadId"].asText()
        draft(accountant, mailbox, someone(), mapOf("threadId" to threadId)).body!!["errors"][0]["code"].asText() shouldBe
            "not_thread_client"
        draft(accountant, mailbox, client, mapOf("threadId" to someone())).body!!["errors"][0]["code"].asText() shouldBe "not_found"
        val reply = draft(accountant, mailbox, client, mapOf("threadId" to threadId))
        send(reply, accountant).status shouldBe 200
        val thread = get("threads/$threadId", accountant)
        thread.body!!["data"]["messageCount"].asInt() shouldBe 2
        val messages = get("messages?thread=$threadId", accountant).body!!["items"]
        messages.size() shouldBe 2
        messages[1]["status"]["key"].asText() shouldBe "sent"
        messages[1]["data"]["direction"].asText() shouldBe "out"
        messages[1]["data"]["channel"].asText() shouldBe "email"
        messages[1]["data"]["body"].asText() shouldBe "Example mail body"
        val replies = outboxWhere(ConversationEvents.REPLY_SENT, "threadId", threadId)
        replies.size shouldBe 1
        replies[0]["messageId"].asText() shouldBe messages[1]["id"].asText()
        replies[0]["channel"].asText() shouldBe "email"
        replies[0]["authorId"].asText() shouldBe accountant.sub
        replies[0]["clientId"].asText() shouldBe client
        replies[0].toString() shouldNotContain "Example mail body"
    }

    @Test
    fun `row-level security shows a query only the mail of the firm it bound`() {
        val accountant = accountant(newFirm())
        val mail = draft(accountant, null)
        val count = { firm: String? ->
            inFirm(firm) {
                jdbc
                    .sql("select count(*) from mail where id = ?")
                    .param(UUID.fromString(mail.id))
                    .query(Int::class.java)
                    .single()
            }
        }
        count(accountant.firm) shouldBe 1
        count(newFirm()) shouldBe 0
        count(null) shouldBe 0
    }
}
