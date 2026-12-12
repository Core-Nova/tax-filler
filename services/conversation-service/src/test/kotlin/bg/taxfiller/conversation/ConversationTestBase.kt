package bg.taxfiller.conversation

import bg.taxfiller.conversation.crypto.HmacInboundSignature
import bg.taxfiller.conversation.event.MemberEventsListener
import bg.taxfiller.conversation.event.PracticeEventsListener
import bg.taxfiller.messaging.ClientAccessChanged
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.FirmEvents
import bg.taxfiller.messaging.MemberJoined
import bg.taxfiller.messaging.PortalAccessChanged
import bg.taxfiller.messaging.PracticeEvents
import bg.taxfiller.security.TestTokens
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import io.kotest.matchers.shouldBe
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.delete
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.patch
import org.springframework.test.web.servlet.post
import org.springframework.transaction.support.TransactionTemplate
import java.time.Instant
import java.util.HexFormat
import java.util.UUID

/** A firm member as the tests use them: their account id and a token for their roles in [firm]. */
data class Member(
    val sub: String,
    val firm: String,
    val token: String,
)

/** A response read once: status, body as JSON (or null) and the ETag. */
data class Answer(
    val status: Int,
    val body: JsonNode?,
    val etag: String?,
) {
    val id: String get() = body!!["id"].asText()
    val version: Int get() = body!!["version"].asInt()
    val code: String? get() = body?.get("code")?.asText()

    fun ifMatch(): String = "\"$version\""
}

/**
 * Shared set-up of the conversation-service tests: one application (consumers, relay and snooze sweep off,
 * `firm.conversation` on, a made-up provider secret), firm members with tokens from [TestTokens], short helpers for
 * the record calls, and a signed inbound webhook call. The firm's e-mail goes to [mailServer] and template names come
 * from [clientNames]. Client groups live in practice-service, so a client here is a
 * random id; a restricted one is announced through the practice event listener. Synthetic data only: made-up
 * addresses on example.test, random UUIDs.
 */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, CONVERSATION_ON, SWEEP_OFF, SECRET_ON, SCHEDULE_OFF])
@AutoConfigureMockMvc
@Import(TestBeans::class)
abstract class ConversationTestBase {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) = databaseProperties(registry)
    }

    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    @Autowired lateinit var json: ObjectMapper

    @Autowired lateinit var jdbc: JdbcClient

    @Autowired lateinit var tx: TransactionTemplate

    @Autowired lateinit var practice: PracticeEventsListener

    @Autowired lateinit var memberEvents: MemberEventsListener

    @Autowired lateinit var mailServer: FakeMailSender

    @Autowired lateinit var clientNames: FakeClientNames

    protected fun newFirm(): String = someone()

    protected fun member(
        firm: String,
        vararg roles: String,
    ): Member {
        val sub = someone()
        return Member(sub, firm, tokens.member(sub, firm, roles.toList()))
    }

    protected fun partner(firm: String) = member(firm, "partner")

    protected fun accountant(firm: String) = member(firm, "accountant")

    protected fun read(response: MockHttpServletResponse): Answer {
        val text = response.contentAsString
        return Answer(response.status, if (text.isBlank()) null else json.readTree(text), response.getHeader("ETag"))
    }

    protected fun create(
        path: String,
        who: Member,
        body: Any,
        key: String = someone(),
    ): Answer =
        read(
            mvc
                .post("/v1/$path") {
                    header("Authorization", "Bearer ${who.token}")
                    header("Idempotency-Key", key)
                    contentType = MediaType.APPLICATION_JSON
                    content = json.writeValueAsString(body)
                }.andReturn()
                .response,
        )

    protected fun post(
        path: String,
        who: Member,
        body: Any,
    ): Answer =
        read(
            mvc
                .post("/v1/$path") {
                    header("Authorization", "Bearer ${who.token}")
                    contentType = MediaType.APPLICATION_JSON
                    content = json.writeValueAsString(body)
                }.andReturn()
                .response,
        )

    /** A command route (`POST /v1/<path>`) at the version read. */
    protected fun postAt(
        path: String,
        who: Member,
        ifMatch: String?,
        body: Any,
    ): Answer =
        read(
            mvc
                .post("/v1/$path") {
                    header("Authorization", "Bearer ${who.token}")
                    if (ifMatch != null) header("If-Match", ifMatch)
                    contentType = MediaType.APPLICATION_JSON
                    content = json.writeValueAsString(body)
                }.andReturn()
                .response,
        )

    /** A mailbox of [who]'s firm made live by a first inbound message (`live` sends mail). */
    protected fun liveMailbox(
        who: Member,
        address: String = "office-${someone().take(8)}@example.test",
    ): Answer {
        val (mailbox, token) = newMailbox(who, address)
        inbound(token, mail()).status shouldBe 202
        return get("mailboxes/${mailbox.id}", who)
    }

    protected fun get(
        path: String,
        who: Member,
    ): Answer = read(mvc.get("/v1/$path") { header("Authorization", "Bearer ${who.token}") }.andReturn().response)

    protected fun patch(
        path: String,
        who: Member,
        ifMatch: String?,
        body: Any,
    ): Answer =
        read(
            mvc
                .patch("/v1/$path") {
                    header("Authorization", "Bearer ${who.token}")
                    if (ifMatch != null) header("If-Match", ifMatch)
                    contentType = MediaType.parseMediaType("application/merge-patch+json")
                    content = json.writeValueAsString(body)
                }.andReturn()
                .response,
        )

    protected fun move(
        path: String,
        who: Member,
        ifMatch: String?,
        to: String,
        input: Map<String, Any?> = emptyMap(),
    ): Answer =
        read(
            mvc
                .post("/v1/$path/transitions") {
                    header("Authorization", "Bearer ${who.token}")
                    if (ifMatch != null) header("If-Match", ifMatch)
                    contentType = MediaType.APPLICATION_JSON
                    content = json.writeValueAsString(mapOf("to" to to, "input" to input))
                }.andReturn()
                .response,
        )

    protected fun delete(
        path: String,
        who: Member,
        ifMatch: String?,
    ): Answer =
        read(
            mvc
                .delete("/v1/$path") {
                    header("Authorization", "Bearer ${who.token}")
                    if (ifMatch != null) header("If-Match", ifMatch)
                }.andReturn()
                .response,
        )

    /** A new mailbox of [who]'s firm and its inbound token (from the address shown once, `in+<token>@domain`). */
    protected fun newMailbox(
        who: Member,
        address: String = "office-${someone().take(8)}@example.test",
    ): Pair<Answer, String> {
        val created = create("mailboxes", who, mapOf("address" to address, "kind" to "shared", "method" to "forwarding"))
        created.status shouldBe 201
        val inbound = created.body!!["data"]["inboundAddress"].asText()
        return created to inbound.substringAfter("in+").substringBefore("@")
    }

    /** A made-up inbound message (the provider's parsed shape). */
    protected fun mail(
        messageId: String = "<${someone()}@mail.example.test>",
        extra: Map<String, Any?> = emptyMap(),
    ): Map<String, Any?> =
        mapOf(
            "messageId" to messageId,
            "from" to "anna@example.test",
            "to" to listOf("office@example.test"),
            "subject" to "Example subject",
            "text" to "Example body text",
            "receivedAt" to Instant.now().toString(),
        ) + extra

    /** The provider's webhook call for [token], signed with [secret] at [timestamp]. */
    protected fun inbound(
        token: String,
        body: Map<String, Any?>,
        timestamp: String = Instant.now().toString(),
        secret: String = INBOUND_SECRET,
        signature: String? = null,
    ): MockHttpServletResponse {
        val bytes = json.writeValueAsBytes(body)
        val signed = signature ?: HexFormat.of().formatHex(HmacInboundSignature.sign(secret, timestamp, bytes))
        return mvc
            .post("/v1/inbound/$token") {
                header("X-Signature", signed)
                header("X-Timestamp", timestamp)
                contentType = MediaType.APPLICATION_JSON
                content = bytes
            }.andReturn()
            .response
    }

    /** A mailbox of [who]'s firm (made by a partner) that took one message: the triage item as [who] reads it. */
    protected fun newItem(who: Member): Answer {
        val (mailbox, token) = newMailbox(partner(who.firm))
        inbound(token, mail()).status shouldBe 202
        val items = get("triage-items?mailbox=${mailbox.id}", who).body!!["items"]
        items.size() shouldBe 1
        return get("triage-items/${items[0]["id"].asText()}", who)
    }

    /** practice-service announces that [clientId] is restricted to [members]. */
    protected fun restrict(
        firm: String,
        clientId: String,
        vararg members: String,
    ) {
        val event =
            ClientAccessChanged(
                UUID.randomUUID(),
                Instant.now(),
                UUID.fromString(firm),
                null,
                UUID.fromString(clientId),
                true,
                members.toList(),
            )
        practice.onClientAccessChanged(
            Event(PracticeEvents.CLIENT_ACCESS_CHANGED, json.writeValueAsBytes(event), event.eventId.toString(), 1),
        )
    }

    /** identity announces that [who] joined their firm (an active member, who may be mentioned); answers the membership id. */
    protected fun joined(who: Member): UUID {
        val membership = UUID.randomUUID()
        val event =
            MemberJoined(
                UUID.randomUUID(),
                Instant.now(),
                UUID.fromString(who.firm),
                UUID.randomUUID(),
                membership,
                UUID.fromString(who.sub),
                listOf("accountant"),
            )
        memberEvents.onJoined(Event(FirmEvents.MEMBER_JOINED, json.writeValueAsBytes(event), event.eventId.toString(), 1))
        return membership
    }

    /** A portal contact of [clientId] in [firm]: practice-service announces their portal access; their token says `contact`. */
    protected fun contact(
        firm: String,
        clientId: String,
    ): Member {
        val sub = someone()
        val access =
            PortalAccessChanged(
                UUID.randomUUID(),
                Instant.now(),
                UUID.fromString(firm),
                null,
                UUID.randomUUID(),
                UUID.fromString(clientId),
                UUID.randomUUID(),
                sub,
                true,
                emptyList(),
                emptyList(),
            )
        practice.onPortalAccessChanged(
            Event(PracticeEvents.PORTAL_ACCESS_CHANGED, json.writeValueAsBytes(access), access.eventId.toString(), 1),
        )
        return Member(sub, firm, tokens.member(sub, firm, listOf("contact")))
    }

    protected fun <T> inFirm(
        firm: String?,
        work: () -> T,
    ): T {
        @Suppress("UNCHECKED_CAST")
        return tx.execute {
            if (firm != null) {
                jdbc
                    .sql("select set_config('app.firm_id', ?, true)")
                    .param(firm)
                    .query(String::class.java)
                    .single()
            }
            work()
        } as T
    }

    /** Outbox payloads of [subject] whose [field] is [value], oldest first. */
    protected fun outboxWhere(
        subject: String,
        field: String,
        value: String,
    ): List<JsonNode> =
        jdbc
            .sql("select payload::text from outbox_event where subject = ? and payload ->> ? = ? order by created_at, id")
            .params(subject, field, value)
            .query(String::class.java)
            .list()
            .map { json.readTree(it) }

    /** The status keys of a record's history, newest first (`-` for lines without a move). */
    protected fun historyMoves(
        path: String,
        who: Member,
    ): List<String> = get("$path/history", who).body!!["items"].map { if (it.path("to").isTextual) it["to"].asText() else "-" }
}
