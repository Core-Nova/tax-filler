package bg.taxfiller.conversation

import bg.taxfiller.messaging.ConversationEvents
import bg.taxfiller.messaging.NotifyContract
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import java.util.UUID

/** Threads, messages and client chat: reads, edits, moves, the read state, who may see and write what, events and the seal. */
class ThreadMessageTest : ConversationTestBase() {
    /** The e-mail thread an inbound message made in [who]'s firm, as [who] reads it. */
    private fun mailThread(
        who: Member,
        subject: String = "Example-subject-${someone().take(8)}",
    ): Answer {
        val (_, token) = newMailbox(partner(who.firm))
        inbound(token, mail(extra = mapOf("subject" to subject))).status shouldBe 202
        val items = get("threads?q=$subject", who).body!!["items"]
        items.size() shouldBe 1
        return get("threads/${items[0]["id"].asText()}", who)
    }

    private fun chat(
        who: Member,
        clientId: String,
        body: String = "Example chat text",
        key: String = someone(),
    ): Answer = create("messages", who, mapOf("clientId" to clientId, "body" to body), key)

    private fun storedText(
        firm: String,
        table: String,
        id: String,
    ): String =
        inFirm(firm) {
            jdbc
                .sql("select data::text from $table where id = ?")
                .param(UUID.fromString(id))
                .query(String::class.java)
                .single()
        }

    @Test
    fun `an inbound thread is listed and read with its subject opened, found by its whole subject only`() {
        val accountant = accountant(newFirm())
        val thread = mailThread(accountant, "Example-Thread-Subject-${someone().take(6)}")
        val data = thread.body!!["data"]
        thread.status shouldBe 200
        thread.etag shouldBe "\"1\""
        data["channel"].asText() shouldBe "email"
        data["messageCount"].asInt() shouldBe 1
        data["unreadCount"].asInt() shouldBe 1
        data.has("subjectIndex") shouldBe false
        thread.body!!["status"]["key"].asText() shouldBe "open"
        thread.body!!["actions"].map { it["key"].asText() } shouldContainExactly listOf("archive", "edit")
        val subject = data["subject"].asText()
        get("threads?q=${subject.uppercase()}", accountant).body!!["items"].size() shouldBe 1
        get("threads?q=${subject.take(10)}", accountant).body!!["items"].size() shouldBe 0
        storedText(accountant.firm, "thread", thread.id) shouldNotContain subject
        get("threads?channel=email&status=open", accountant).body!!["counts"]["open"].asInt() shouldBe 1
        get("threads?sort=-lastMessageAt", accountant).status shouldBe 200
        get("threads?sort=title", accountant).code shouldBe "validation_failed"
    }

    @Test
    fun `a thread's tags and subject change at the version read, with field names in its history`() {
        val firm = newFirm()
        val reception = member(firm, "reception")
        val thread = mailThread(reception)
        val entity = someone()
        patch("threads/${thread.id}", reception, null, mapOf("entityIds" to listOf(entity))).status shouldBe 428
        val edited =
            patch(
                "threads/${thread.id}",
                reception,
                thread.ifMatch(),
                mapOf("entityIds" to listOf(entity, entity), "subject" to "Renamed-subject", "messageCount" to 99, "clientId" to someone()),
            )
        edited.status shouldBe 200
        edited.body!!["data"]["entityIds"].map { it.asText() } shouldContainExactly listOf(entity)
        edited.body!!["data"]["subject"].asText() shouldBe "Renamed-subject"
        edited.body!!["data"]["messageCount"].asInt() shouldBe 1
        edited.body!!["data"].has("clientId") shouldBe false
        patch("threads/${thread.id}", reception, thread.ifMatch(), mapOf("subject" to "Again")).code shouldBe "record_changed"
        get("threads?q=RENAMED-subject", reception).body!!["items"].size() shouldBe 1
        get("threads?entity=$entity", reception).body!!["items"].size() shouldBe 1
        val history = get("threads/${thread.id}/history", reception).body!!["items"]
        history[0]["changes"].map { it.asText() } shouldContainExactly listOf("entityIds", "subject")
        history.toString() shouldNotContain "Renamed-subject"
        val readOnly = member(firm, "read-only")
        patch("threads/${thread.id}", readOnly, edited.ifMatch(), mapOf("subject" to "x")).code shouldBe "permission_missing"
        get("threads", readOnly).code shouldBe "permission_missing"
    }

    @Test
    fun `a thread is archived and reopened, and an archived one cannot be archived again`() {
        val accountant = accountant(newFirm())
        val thread = mailThread(accountant)
        val archived = move("threads/${thread.id}", accountant, thread.ifMatch(), "archived")
        archived.status shouldBe 200
        archived.body!!["actions"].map { it["key"].asText() } shouldContainExactly listOf("reopen", "edit")
        move("threads/${thread.id}", accountant, archived.ifMatch(), "archived").code shouldBe "transition_not_allowed"
        move("threads/${thread.id}", accountant, thread.ifMatch(), "open").code shouldBe "record_changed"
        move("threads/${thread.id}", accountant, archived.ifMatch(), "open").body!!["status"]["key"].asText() shouldBe "open"
        historyMoves("threads/${thread.id}", accountant).take(2) shouldContainExactly listOf("open", "archived")
    }

    @Test
    fun `another firm's thread and a restricted client's thread are not found`() {
        val firm = newFirm()
        val partner = partner(firm)
        val accountant = accountant(firm)
        val client = someone()
        val message = chat(partner, client)
        message.status shouldBe 201
        val threadId = message.body!!["data"]["threadId"].asText()
        get("threads/$threadId", accountant).status shouldBe 200
        restrict(firm, client, partner.sub)
        get("threads/$threadId", accountant).code shouldBe "not_found"
        get("messages/${message.id}", accountant).code shouldBe "not_found"
        get("messages?thread=$threadId", accountant).code shouldBe "not_found"
        get("threads?client=$client", accountant).body!!["items"].size() shouldBe 0
        get("threads/$threadId", partner).status shouldBe 200
        get("messages?thread=$threadId", partner).body!!["items"].size() shouldBe 1
        chat(accountant, client).body!!["errors"][0]["field"].asText() shouldBe "clientId"
        val stranger = partner(newFirm())
        get("threads/$threadId", stranger).code shouldBe "not_found"
        get("messages?thread=$threadId", stranger).code shouldBe "not_found"
        get("messages/${message.id}", stranger).code shouldBe "not_found"
    }

    @Test
    fun `a member's chat message makes the client's chat thread once, is sent, and a retry makes nothing new`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val client = someone()
        val key = someone()
        val first = chat(accountant, client, key = key)
        first.status shouldBe 201
        first.body!!["status"]["key"].asText() shouldBe "sent"
        first.body!!["data"]["direction"].asText() shouldBe "out"
        first.body!!["data"]["authorKind"].asText() shouldBe "member"
        first.body!!["data"]["authorId"].asText() shouldBe accountant.sub
        first.body!!["data"]["body"].asText() shouldBe "Example chat text"
        first.body!!["data"].has("clientId") shouldBe false
        first.body!!["actions"].size() shouldBe 0
        chat(accountant, client, key = key).id shouldBe first.id
        val second = chat(accountant, client, "Second example text")
        second.body!!["data"]["threadId"] shouldBe first.body!!["data"]["threadId"]
        val threadId = first.body!!["data"]["threadId"].asText()
        val thread = get("threads/$threadId", accountant).body!!["data"]
        thread["channel"].asText() shouldBe "chat"
        thread["clientId"].asText() shouldBe client
        thread["messageCount"].asInt() shouldBe 2
        thread["unreadCount"].asInt() shouldBe 0
        val listed = get("messages?thread=$threadId", accountant).body!!["items"]
        listed.map { it["id"].asText() } shouldContainExactly listOf(first.id, second.id)
        get("messages?client=$client", accountant).body!!["items"].size() shouldBe 2
        get("messages?client=${someone()}", accountant).body!!["items"].size() shouldBe 0
        storedText(firm, "message", first.id) shouldNotContain "Example chat text"
        create("messages", accountant, mapOf("threadId" to threadId, "body" to "Reply text")).status shouldBe 201
        create("messages", accountant, mapOf("threadId" to threadId, "clientId" to client, "body" to "x")).code shouldBe "validation_failed"
        create("messages", accountant, mapOf("body" to "x")).body!!["errors"][0]["field"].asText() shouldBe "threadId"
        create("messages", accountant, mapOf("clientId" to client, "body" to "")).code shouldBe "validation_failed"
        get("messages", accountant).body!!["errors"][0]["field"].asText() shouldBe "thread"
        create("messages", member(firm, "read-only"), mapOf("clientId" to client, "body" to "x")).code shouldBe "permission_missing"
    }

    @Test
    fun `a member cannot chat in an e-mail thread that is filed to no client`() {
        val accountant = accountant(newFirm())
        val thread = mailThread(accountant)
        val answer = create("messages", accountant, mapOf("threadId" to thread.id, "body" to "x"))
        answer.body!!["errors"][0]["code"].asText() shouldBe "no_client"
    }

    @Test
    fun `a portal contact writes to the firm in their client's chat, unread for the firm, with an event of ids only`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val client = someone()
        val contact = contact(firm, client)
        val written = chat(contact, client, "Example question text")
        written.status shouldBe 201
        written.body!!["status"]["key"].asText() shouldBe "received"
        written.body!!["data"]["direction"].asText() shouldBe "in"
        written.body!!["data"]["authorKind"].asText() shouldBe "contact"
        val threadId = written.body!!["data"]["threadId"].asText()
        get("threads/$threadId", accountant).body!!["data"]["unreadCount"].asInt() shouldBe 1
        get("messages?client=$client", contact).body!!["items"].size() shouldBe 1
        get("messages?thread=$threadId", contact).body!!["items"].size() shouldBe 1
        val events = outboxWhere(ConversationEvents.MESSAGE_RECEIVED, "messageId", written.id)
        events.size shouldBe 1
        events[0]["channel"].asText() shouldBe "chat"
        events[0]["threadId"].asText() shouldBe threadId
        events[0]["clientId"].asText() shouldBe client
        events[0].toString() shouldNotContain "Example question text"
        chat(contact, someone()).body!!["errors"][0]["code"].asText() shouldBe "not_found"
        get("messages?client=${someone()}", contact).code shouldBe "not_found"
        (get("threads", contact).status in setOf(403, 404)) shouldBe true
        (get("messages/${written.id}", contact).status in setOf(403, 404)) shouldBe true
        val mail = mailThread(accountant)
        get("messages?thread=${mail.id}", contact).code shouldBe "not_found"
        create("messages", contact, mapOf("threadId" to mail.id, "body" to "x")).body!!["errors"][0]["code"].asText() shouldBe "not_found"
    }

    @Test
    fun `a member writing in a client's chat asks for a notification of its portal contacts, ids only`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val client = someone()
        val quiet = chat(accountant, client)
        quiet.status shouldBe 201
        outboxWhere(NotifyContract.REQUESTED, "eventKey", "conversation.chat_message")
            .filter { it["refs"]["messageId"].asText() == quiet.id }
            .shouldBeEmpty()
        val first = contact(firm, client)
        val second = contact(firm, client)
        contact(firm, someone())
        val written = chat(accountant, client, "Example answer text")
        val asked = outboxWhere(NotifyContract.REQUESTED, "firmId", firm).filter { it["refs"]["messageId"].asText() == written.id }
        asked.size shouldBe 1
        asked[0]["eventKey"].asText() shouldBe "conversation.chat_message"
        asked[0]["recipientAudience"].asText() shouldBe "contact"
        asked[0]["recipientIds"].map { it.asText() }.toSet() shouldBe setOf(first.sub, second.sub)
        asked[0]["refs"]["clientId"].asText() shouldBe client
        asked[0]["refs"]["threadId"].asText() shouldBe written.body!!["data"]["threadId"].asText()
        asked[0]["actorId"].asText() shouldBe accountant.sub
        asked[0].toString() shouldNotContain "Example answer text"
        val back = chat(first, client)
        outboxWhere(NotifyContract.REQUESTED, "firmId", firm).filter { it["refs"]["messageId"].asText() == back.id }.shouldBeEmpty()
    }

    @Test
    fun `marking a message read and unread moves its thread's unread count, a sent message does not move`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val client = someone()
        val received = chat(contact(firm, client), client)
        val threadId = received.body!!["data"]["threadId"].asText()
        val message = get("messages/${received.id}", accountant)
        message.body!!["actions"].map { it["key"].asText() } shouldContainExactly listOf("read")
        move("messages/${received.id}", accountant, null, "read").status shouldBe 428
        val read = move("messages/${received.id}", accountant, message.ifMatch(), "read")
        read.body!!["status"]["key"].asText() shouldBe "read"
        get("threads/$threadId", accountant).body!!["data"]["unreadCount"].asInt() shouldBe 0
        move("messages/${received.id}", accountant, message.ifMatch(), "received").code shouldBe "record_changed"
        move("messages/${received.id}", accountant, read.ifMatch(), "received").status shouldBe 200
        get("threads/$threadId", accountant).body!!["data"]["unreadCount"].asInt() shouldBe 1
        historyMoves("threads/$threadId", accountant).size shouldBe 4
        val sent = chat(accountant, client)
        move("messages/${sent.id}", accountant, sent.ifMatch(), "read").code shouldBe "transition_not_allowed"
        move("messages/${received.id}", member(firm, "read-only"), "\"3\"", "read").code shouldBe "permission_missing"
    }

    @Test
    fun `a message to an archived thread reopens it`() {
        val accountant = accountant(newFirm())
        val client = someone()
        val first = chat(accountant, client)
        val threadId = first.body!!["data"]["threadId"].asText()
        val thread = get("threads/$threadId", accountant)
        move("threads/$threadId", accountant, thread.ifMatch(), "archived").status shouldBe 200
        create("messages", accountant, mapOf("threadId" to threadId, "body" to "x")).status shouldBe 201
        get("threads/$threadId", accountant).body!!["status"]["key"].asText() shouldBe "open"
    }

    @Test
    fun `row-level security shows threads, messages and their seals to their own firm only`() {
        val accountant = accountant(newFirm())
        val message = chat(accountant, someone())
        val count = { firm: String?, table: String ->
            inFirm(firm) { jdbc.sql("select count(*) from $table").query(Int::class.java).single() }
        }
        listOf("thread", "message", "sealed_content").forEach { table ->
            (count(accountant.firm, table) > 0) shouldBe true
            count(newFirm(), table) shouldBe 0
            count(null, table) shouldBe 0
        }
        message.status shouldBe 201
    }
}
