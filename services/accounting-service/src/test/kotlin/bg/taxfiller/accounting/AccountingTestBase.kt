package bg.taxfiller.accounting

import bg.taxfiller.accounting.event.MemberEventsListener
import bg.taxfiller.accounting.event.PracticeEventsListener
import bg.taxfiller.messaging.ClientAccessChanged
import bg.taxfiller.messaging.ClientStatusChanged
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.FirmEvents
import bg.taxfiller.messaging.MemberJoined
import bg.taxfiller.messaging.PortalAccessChanged
import bg.taxfiller.messaging.PracticeEvents
import bg.taxfiller.security.TestTokens
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.BeforeEach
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
 * Shared set-up of the accounting-service tests: one application (consumers and relay off, every flag of the service on),
 * firm members with tokens from [TestTokens] and short helpers for the record calls. Client groups live in
 * practice-service, so a client here is a random id; a restricted one is announced through the practice event
 * listener. Synthetic data only: made-up names, random UUIDs and identifiers of zeros.
 */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, RESEAL_OFF, ACCOUNTING_ON])
@AutoConfigureMockMvc
@Import(TestBeans::class)
abstract class AccountingTestBase {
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

    @Autowired lateinit var engine: FakeVatEngine

    @Autowired lateinit var entities: FakeEntities

    @Autowired lateinit var payrollEngine: FakePayrollEngine

    @Autowired lateinit var corporateEngine: FakeCorporateEngine

    @Autowired lateinit var assetCaps: FakeAssetTaxCaps

    @BeforeEach
    fun engineAnswers() {
        engine.reset()
        payrollEngine.reset()
        corporateEngine.reset()
        assetCaps.known = emptyMap()
    }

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

    protected fun assistant(firm: String) = member(firm, "assistant")

    /** An entity practice-service knows, of a new client group unless [clientId] names one. */
    protected fun entity(clientId: String = someone()): String = someone().also { entities.add(it, clientId) }

    /** A profile whose entity is registered for VAT from 2020. */
    protected fun newProfile(
        who: Member,
        entityId: String = entity(),
        facts: Map<String, Any> = emptyMap(),
    ): Answer = create("accounting-profiles", who, REGISTERED + facts + ("entityId" to entityId)).also { it.status shouldBe 201 }

    /** An open VAT month of a new registered entity (or of [entityId], whose profile exists). */
    protected fun newPeriod(
        who: Member,
        month: String = "2026-03",
        entityId: String? = null,
    ): Answer {
        val entity = entityId ?: entity().also { newProfile(who, it) }
        return create("vat/periods", who, mapOf("entityId" to entity, "period" to month)).also { it.status shouldBe 201 }
    }

    /** A typed entry of [periodId]; [fields] add to or replace the plain sale. */
    protected fun newEntry(
        who: Member,
        periodId: String,
        fields: Map<String, Any?> = emptyMap(),
    ): Answer =
        create("vat/entries", who, sale(someone().take(10)) + mapOf("periodId" to periodId) + fields).also { it.status shouldBe 201 }

    /** A new entry that is already marked ready. */
    protected fun readyEntry(
        who: Member,
        periodId: String,
        fields: Map<String, Any?> = emptyMap(),
    ): Answer {
        val entry = newEntry(who, periodId, fields)
        return move("vat/entries/${entry.id}", who, entry.ifMatch(), "ready").also { it.status shouldBe 200 }
    }

    protected fun sale(number: String): Map<String, Any?> =
        mapOf(
            "ledger" to "sales",
            "documentType" to "01",
            "documentNumber" to number,
            "documentDate" to "2026-03-10",
            "partnerId" to "BG000000000",
            "partnerName" to "Примерен партньор",
            "amounts" to mapOf("11" to "100.00", "12" to "20.00"),
        )

    /** Moves the month to [to] at its current version. */
    protected fun period(
        id: String,
        who: Member,
        to: String,
        input: Map<String, Any?> = emptyMap(),
    ): Answer = move("vat/periods/$id", who, get("vat/periods/$id", who).ifMatch(), to, input)

    protected fun read(response: MockHttpServletResponse): Answer {
        val text = response.getContentAsString(Charsets.UTF_8)
        return Answer(response.status, if (text.isBlank()) null else json.readTree(text), response.getHeader("ETag"))
    }

    protected fun create(
        path: String,
        who: Member,
        body: Any,
        key: String = someone(),
        ifMatch: String? = null,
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

    protected fun post(
        path: String,
        who: Member,
        body: Any,
        ifMatch: String? = null,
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

    /** `PUT` of [path]. */
    protected fun put(
        path: String,
        who: Member,
        body: Any,
        ifMatch: String? = null,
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

    /** practice-service announces that [client] moved to status [to] at [at]. */
    protected fun clientStatus(
        firm: String,
        client: String,
        to: String,
        at: String,
    ) {
        val event =
            ClientStatusChanged(UUID.randomUUID(), Instant.parse(at), UUID.fromString(firm), null, UUID.fromString(client), "client", to)
        practice.onClientStatusChanged(
            Event(PracticeEvents.CLIENT_STATUS_CHANGED, json.writeValueAsBytes(event), event.eventId.toString(), 1),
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

    /** The rows of [table] a query sees with [firm] bound (null: none). */
    protected fun count(
        table: String,
        firm: String?,
    ): Int = inFirm(firm) { jdbc.sql("select count(*) from $table").query(Int::class.java).single() }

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

/** Facts of an entity registered for VAT since 2020, with a representative; made-up numbers of zeros. */
internal val REGISTERED: Map<String, Any> =
    mapOf(
        "vatRegistrations" to listOf(mapOf("vatNumber" to "BG000000000", "ground" to "art96", "from" to "2020-01-01")),
        "representatives" to listOf(mapOf("name" to "Примерно Лице", "capacity" to "representative", "from" to "2020-01-01")),
    )
