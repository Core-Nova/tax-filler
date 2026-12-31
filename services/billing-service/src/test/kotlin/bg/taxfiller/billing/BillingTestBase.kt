package bg.taxfiller.billing

import bg.taxfiller.billing.client.HmacWebhookSignature
import bg.taxfiller.billing.event.MemberEventsListener
import bg.taxfiller.billing.event.PracticeEventsListener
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
import java.time.ZoneId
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
 * Shared set-up of the billing-service tests: one application (consumers and relay off, `firm.billing` on),
 * firm members with tokens from [TestTokens] and short helpers for the record calls. Client groups live in
 * practice-service, so a client here is a random id; a restricted one is announced through the practice event
 * listener; engagements are a fake of practice-service. Synthetic data only: made-up texts and random UUIDs.
 */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, SWEEP_OFF, WEBHOOK_SECRET_ON, BILLING_ON])
@AutoConfigureMockMvc
@Import(TestBeans::class)
abstract class BillingTestBase {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) = databaseProperties(registry)

        /** A made-up client as written on an invoice. */
        val CLIENT = mapOf("name" to "Sample Client Ltd", "address" to "2 Sample Road, Sampletown", "identificationNumber" to "111111111")
    }

    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    @Autowired lateinit var json: ObjectMapper

    @Autowired lateinit var jdbc: JdbcClient

    @Autowired lateinit var tx: TransactionTemplate

    @Autowired lateinit var practice: PracticeEventsListener

    @Autowired lateinit var memberEvents: MemberEventsListener

    @Autowired lateinit var engagements: FakeEngagementFees

    protected fun newFirm(): String = someone()

    protected fun member(
        firm: String,
        vararg roles: String,
    ): Member {
        val sub = someone()
        return Member(sub, firm, tokens.member(sub, firm, roles.toList()))
    }

    /** A partner of a firm that has stated its own details for invoices and is registered for VAT (V50). */
    protected fun partner(firm: String): Member {
        stateIssuer(firm)
        return member(firm, "partner")
    }

    /** The settings of [firm] with the defaults and made-up details of its own, unless it has some already. */
    private fun stateIssuer(firm: String) {
        inFirm(firm) {
            jdbc
                .sql(
                    "insert into billing_settings (firm_id, payment_term_days, pause_on_overdue, overdue_days, first_invoice_number, " +
                        "issuer_name, issuer_address, issuer_identification_number, issuer_vat_number, vat_registered, updated_by, " +
                        "updated_at) values (?::uuid, 14, false, 0, 1, 'Example Accounting Ltd', '1 Example Street, Exampleville', " +
                        "'000000000', 'BG000000000', true, 'test', now()) on conflict do nothing",
                ).param(firm)
                .update()
        }
    }

    protected fun accountant(firm: String) = member(firm, "accountant")

    /** An extra work record of [clientId] worth [amount] EUR (work done in 2026). */
    protected fun newExtraWork(
        who: Member,
        clientId: String = someone(),
        amount: String = "80.00",
    ): Answer {
        val body =
            mapOf(
                "clientId" to clientId,
                "description" to "Example extra work",
                "workDate" to "2026-11-20",
                "hours" to "2",
                "amount" to mapOf("amount" to amount, "currency" to "EUR"),
            )
        return create("extra-work", who, body).also { it.status shouldBe 201 }
    }

    /** A draft invoice of [clientId] for November 2026 with [lines] (one hand-written line of 100.00 by default). */
    protected fun newInvoice(
        who: Member,
        clientId: String = someone(),
        lines: List<Map<String, Any>> = listOf(mapOf("description" to "Monthly bookkeeping", "unitPrice" to "100.00")),
    ): Answer =
        create("invoices", who, mapOf("clientId" to clientId, "period" to "2026-11", "lines" to lines)).also { it.status shouldBe 201 }

    /** Issues [invoice] with a tax event of today and a made-up client, and answers it issued. */
    protected fun issue(
        invoice: Answer,
        who: Member,
    ): Answer = issueWith(invoice, who, issueInput()).also { it.status shouldBe 200 }

    protected fun issueWith(
        invoice: Answer,
        who: Member,
        input: Map<String, Any?>,
    ): Answer = move("invoices/${invoice.id}", who, invoice.ifMatch(), "issued", input)

    /** What a request to issue states: the day of the tax event (today) and the client's made-up details. */
    protected fun issueInput(taxEventDate: LocalDate = sofiaToday()): Map<String, Any?> =
        mapOf("taxEventDate" to taxEventDate.toString(), "recipient" to CLIENT)

    protected fun sofiaToday(): LocalDate = LocalDate.now(ZoneId.of("Europe/Sofia"))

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

    /** A payment of [amount] EUR recorded on [invoice] by [who] (today, a bank transfer). */
    protected fun pay(
        invoice: Answer,
        who: Member,
        amount: String,
        key: String = someone(),
        ifMatch: String? = invoice.ifMatch(),
    ): Answer = payment(invoice.id, who, mapOf("amount" to amount, "currency" to "EUR"), key, ifMatch)

    /** A payment of [amount] in [currency] recorded on [invoice] by [who]. */
    protected fun payIn(
        invoice: Answer,
        who: Member,
        amount: String,
        currency: String,
    ): Answer = payment(invoice.id, who, mapOf("amount" to amount, "currency" to currency), someone(), invoice.ifMatch())

    private fun payment(
        invoiceId: String,
        who: Member,
        money: Map<String, String>,
        key: String,
        ifMatch: String?,
    ): Answer =
        read(
            mvc
                .post("/v1/invoices/$invoiceId/payments") {
                    header("Authorization", "Bearer ${who.token}")
                    header("Idempotency-Key", key)
                    if (ifMatch != null) header("If-Match", ifMatch)
                    contentType = MediaType.APPLICATION_JSON
                    content =
                        json.writeValueAsString(
                            mapOf(
                                "amount" to money,
                                "paidOn" to LocalDate.now(ZoneId.of("Europe/Sofia")).toString(),
                                "method" to "bank_transfer",
                                "reference" to "TEST-REF",
                            ),
                        )
                }.andReturn()
                .response,
        )

    protected fun put(
        path: String,
        who: Member,
        body: Any,
    ): Answer =
        read(
            mvc
                .put("/v1/$path") {
                    header("Authorization", "Bearer ${who.token}")
                    contentType = MediaType.APPLICATION_JSON
                    content = json.writeValueAsString(body)
                }.andReturn()
                .response,
        )

    /** The provider posts [body] to the webhook, signed with [secret] at [at] (the test key and now by default). */
    protected fun webhook(
        body: Any,
        provider: String = "fake",
        secret: String = WEBHOOK_SECRET,
        at: Instant = Instant.now(), // test-quality: allow-clock the provider signature is checked against the real time
    ): Answer {
        val bytes = json.writeValueAsBytes(body)
        val timestamp = at.toString()
        val signature = HexFormat.of().formatHex(HmacWebhookSignature.sign(secret, timestamp, bytes))
        return read(
            mvc
                .post("/v1/webhooks/payments/$provider") {
                    header("X-Signature", signature)
                    header("X-Timestamp", timestamp)
                    contentType = MediaType.APPLICATION_JSON
                    content = bytes
                }.andReturn()
                .response,
        )
    }

    /** A `payment.succeeded` notice of the fake provider for [checkoutId]. */
    protected fun succeeded(
        checkoutId: String,
        amount: String,
        eventId: String = someone(),
    ): Map<String, Any> =
        mapOf(
            "eventId" to eventId,
            "type" to "payment.succeeded",
            "checkoutId" to checkoutId,
            "amount" to mapOf("amount" to amount, "currency" to "EUR"),
            "paidAt" to FIXED_INSTANT.toString(),
        )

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

    /**
     * A portal contact of [clientId] in [firm] with the access [rights] (`pay`, ...) for [entityIds] (all when empty):
     * practice-service announces their portal access; their token says `contact`.
     */
    protected fun contact(
        firm: String,
        clientId: String,
        rights: List<String> = emptyList(),
        entityIds: List<UUID> = emptyList(),
        sub: String = someone(),
    ): Member {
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
                rights,
                entityIds,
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

/** The instant every test event carries unless the test is about time. */
internal val FIXED_INSTANT: Instant = Instant.parse("2026-12-09T10:00:00Z")
