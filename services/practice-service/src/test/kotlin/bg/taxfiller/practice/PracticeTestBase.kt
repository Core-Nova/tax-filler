package bg.taxfiller.practice

import bg.taxfiller.messaging.ContactJoined
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.FirmEvents
import bg.taxfiller.messaging.MemberJoined
import bg.taxfiller.practice.client.SimpleSignatureProvider
import bg.taxfiller.practice.event.MemberEventsListener
import bg.taxfiller.practice.event.PortalJoinListener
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

/** A firm member as the tests use them: their account id and a token for [roles] in [firm]. */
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
 * Shared set-up of the practice-service tests: one application (consumers and relay off, `firm.practice` on), firm
 * members with tokens from [TestTokens], and short helpers for the record calls. Synthetic data only: made-up names,
 * random UUIDs.
 */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, PRACTICE_ON, ESIGN_ON])
@AutoConfigureMockMvc
@Import(TestBeans::class)
abstract class PracticeTestBase {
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

    @Autowired lateinit var portalInvitations: FakePortalInvitations

    @Autowired lateinit var portalJoins: PortalJoinListener

    @Autowired lateinit var memberEvents: MemberEventsListener

    protected fun newFirm(): String = someone()

    /** A member of [firm] with [roles], announced as joined as identity would (`member_status`, AF04). */
    protected fun member(
        firm: String,
        vararg roles: String,
    ): Member {
        val sub = someone()
        val user = UUID.fromString(sub)
        val joined = MemberJoined(UUID.randomUUID(), FIXED_INSTANT, UUID.fromString(firm), user, UUID.randomUUID(), user, roles.toList())
        memberEvents.onJoined(Event(FirmEvents.MEMBER_JOINED, json.writeValueAsBytes(joined), joined.eventId.toString(), 1))
        return Member(sub, firm, tokens.member(sub, firm, roles.toList()))
    }

    /** A member of [firm] whose joining identity never announced (practice does not know them). */
    protected fun unannounced(
        firm: String,
        vararg roles: String,
    ): Member {
        val sub = someone()
        return Member(sub, firm, tokens.member(sub, firm, roles.toList()))
    }

    protected fun partner(firm: String) = member(firm, "partner")

    protected fun accountant(firm: String) = member(firm, "accountant")

    protected fun read(response: MockHttpServletResponse): Answer {
        val text = response.getContentAsString(Charsets.UTF_8)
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

    /** `POST /v1/portal-access/{id}/invite`. */
    protected fun invite(
        accessId: String,
        who: Member,
        ifMatch: String?,
    ): Answer =
        read(
            mvc
                .post("/v1/portal-access/$accessId/invite") {
                    header("Authorization", "Bearer ${who.token}")
                    if (ifMatch != null) header("If-Match", ifMatch)
                }.andReturn()
                .response,
        )

    /** What identity-service announces when [account] accepted [invitation]. */
    protected fun accepted(
        firm: String,
        accessId: String,
        invitation: UUID,
        account: String,
    ) {
        val user = UUID.fromString(account)
        val joined =
            ContactJoined(UUID.randomUUID(), FIXED_INSTANT, UUID.fromString(firm), user, UUID.fromString(accessId), invitation, user)
        portalJoins.onJoined(Event(FirmEvents.CONTACT_JOINED, json.writeValueAsBytes(joined), joined.eventId.toString(), 1))
    }

    /** Invites the contact of [access] and lets [account] accept; returns the access as [who] sees it then. */
    protected fun joinPortal(
        access: Answer,
        who: Member,
        account: String,
    ): Answer {
        invite(access.id, who, access.ifMatch()).status shouldBe 200
        accepted(who.firm, access.id, portalInvitations.lastFor(access.id).invitationId, account)
        return get("portal-access/${access.id}", who)
    }

    protected fun newClient(
        who: Member,
        name: String = "Example Family",
    ): Answer = create("clients", who, mapOf("name" to name, "kind" to "family")).also { it.status shouldBe 201 }

    /**
     * Puts a prospect straight into `client`, as the signed proposal and approved AML file will (later slices): there
     * is no manual move for it.
     */
    protected fun makeActiveClient(
        firm: String,
        clientId: String,
    ) {
        inFirm(firm) {
            jdbc
                .sql(
                    "update client_group set status = 'client', version = version + 1 where id = ?",
                ).param(UUID.fromString(clientId))
                .update()
        }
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

    /** Outbox rows of [subject] whose payload names [clientId], oldest first. */
    protected fun outboxEvents(
        subject: String,
        clientId: String,
    ): List<JsonNode> =
        jdbc
            .sql("select payload::text from outbox_event where subject = ? and payload ->> 'clientId' = ? order by created_at, id")
            .params(subject, clientId)
            .query(String::class.java)
            .list()
            .map { json.readTree(it) }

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

    /** A live catalogue service of [who]'s firm (a partner: `firm.manage`). */
    protected fun service(
        who: Member,
        key: String,
        recurrence: String = "monthly",
    ): Answer =
        create("services", who, mapOf("key" to key, "name" to "Example service $key", "recurrence" to recurrence)).also {
            it.status shouldBe 201
        }

    protected fun entityOf(
        who: Member,
        clientId: String,
    ): Answer =
        create("entities", who, mapOf("clientId" to clientId, "name" to "Example Ltd", "entityKind" to "company")).also {
            it.status shouldBe 201
        }

    protected fun contactOf(
        who: Member,
        clientId: String,
    ): Answer =
        create(
            "contacts",
            who,
            mapOf(
                "clientId" to clientId,
                "name" to "Example Signer",
                "email" to "signer@example.test",
                "roles" to listOf(mapOf("role" to "approver")),
            ),
        ).also { it.status shouldBe 201 }

    protected fun fee(
        amount: String,
        currency: String = "EUR",
    ) = mapOf("amount" to amount, "currency" to currency)

    /** `POST /v1/proposals/{id}/send`. */
    protected fun send(
        proposalId: String,
        who: Member,
        ifMatch: String?,
        body: Map<String, Any?>? = mapOf("message" to "Please sign", "channel" to "portal"),
    ): Answer =
        read(
            mvc
                .post("/v1/proposals/$proposalId/send") {
                    header("Authorization", "Bearer ${who.token}")
                    if (ifMatch != null) header("If-Match", ifMatch)
                    if (body != null) {
                        contentType = MediaType.APPLICATION_JSON
                        content = json.writeValueAsString(body)
                    }
                }.andReturn()
                .response,
        )

    /** The provider's callback for [proposalId], signed with [key] (no token). */
    protected fun signCallback(
        proposalId: String,
        body: Map<String, Any?>,
        key: String = ESIGN_KEY,
    ): Answer {
        val bytes = json.writeValueAsBytes(body)
        val signature = HexFormat.of().formatHex(SimpleSignatureProvider.sign(key, bytes))
        return read(
            mvc
                .post("/v1/proposals/$proposalId/sign-callback") {
                    header("X-Signature", signature)
                    contentType = MediaType.APPLICATION_JSON
                    content = bytes
                }.andReturn()
                .response,
        )
    }
}

/** The instant every test event carries. */
internal val FIXED_INSTANT: java.time.Instant = java.time.Instant.parse("2026-12-09T10:00:00Z")
