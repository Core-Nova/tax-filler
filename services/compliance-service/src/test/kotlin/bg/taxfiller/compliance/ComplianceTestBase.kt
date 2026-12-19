package bg.taxfiller.compliance

import bg.taxfiller.compliance.event.MemberEventsListener
import bg.taxfiller.compliance.event.PracticeEventsListener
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
import org.springframework.test.web.servlet.put
import org.springframework.transaction.support.TransactionTemplate
import java.time.Instant
import java.time.LocalDate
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
 * Shared set-up of the compliance-service tests: one application (consumers and relay off, `firm.compliance` on),
 * firm members with tokens from [TestTokens] and short helpers for the record calls. Client groups live in
 * practice-service, so a client here is a random id; a restricted one is announced through the practice event
 * listener. Synthetic data only: made-up names, random UUIDs and identifiers of zeros.
 */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, SWEEP_OFF, COMPLIANCE_ON])
@AutoConfigureMockMvc
@Import(TestBeans::class)
abstract class ComplianceTestBase {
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

    /** A new AML file for a random client group of [who]'s firm (optionally with answers). */
    protected fun newFile(
        who: Member,
        answers: Map<String, String>? = null,
        clientId: String = someone(),
    ): Answer {
        val body = mutableMapOf<String, Any>("clientId" to clientId)
        answers?.let { body["answers"] = it }
        return create("aml-files", who, body).also { it.status shouldBe 201 }
    }

    /** `PUT` of [path] with `If-Match`. */
    protected fun put(
        path: String,
        who: Member,
        ifMatch: String?,
        body: Any,
    ): Answer =
        read(
            mvc
                .put("/v1/$path") {
                    header("Authorization", "Bearer ${who.token}")
                    if (ifMatch != null) header("If-Match", ifMatch)
                    contentType = MediaType.APPLICATION_JSON
                    content = json.writeValueAsString(body)
                }.andReturn()
                .response,
        )

    /** `POST` of a part with `If-Match` and an `Idempotency-Key`. */
    protected fun addPart(
        path: String,
        who: Member,
        ifMatch: String?,
        body: Any,
        key: String = someone(),
    ): Answer =
        read(
            mvc
                .post("/v1/$path") {
                    header("Authorization", "Bearer ${who.token}")
                    header("Idempotency-Key", key)
                    if (ifMatch != null) header("If-Match", ifMatch)
                    contentType = MediaType.APPLICATION_JSON
                    content = json.writeValueAsString(body)
                }.andReturn()
                .response,
        )

    /** Ticks every check a submission needs (the register extract dated today) and answers the file as it is then. */
    protected fun completeChecks(
        file: Answer,
        who: Member,
    ): Answer {
        var current = file
        listOf("id", "reg", "ubo", "funds", "pep", "rating").forEach { key ->
            // test-quality: allow-clock the service checks these dates against the real day
            val body = if (key == "reg") mapOf("done" to true, "evidenceDate" to LocalDate.now().toString()) else mapOf("done" to true)
            current = put("aml-files/${file.id}/checks/$key", who, current.ifMatch(), body)
            current.status shouldBe 200
        }
        return current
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
                FIXED_INSTANT,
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

    /** identity announces that [who] joined their firm (an active member). */
    protected fun joined(who: Member) {
        val event =
            MemberJoined(
                UUID.randomUUID(),
                FIXED_INSTANT,
                UUID.fromString(who.firm),
                UUID.randomUUID(),
                UUID.randomUUID(),
                UUID.fromString(who.sub),
                listOf("accountant"),
            )
        memberEvents.onJoined(Event(FirmEvents.MEMBER_JOINED, json.writeValueAsBytes(event), event.eventId.toString(), 1))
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
                FIXED_INSTANT,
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

/** The instant every test event carries. */
internal val FIXED_INSTANT: java.time.Instant = java.time.Instant.parse("2026-12-09T10:00:00Z")
