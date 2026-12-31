package bg.taxfiller.billing

import bg.taxfiller.billing.event.PlanEventSubjects
import bg.taxfiller.security.Scopes
import com.fasterxml.jackson.databind.JsonNode
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import java.time.Duration

/**
 * V42: what a plan's offer and confirmation tell the buyer, the return a one-return plan names, ending a contract apart
 * from the right of withdrawal, and the check before an account is deleted. Made-up plans and trader, random ids.
 */
@SpringBootTest(
    properties = [
        CONSUMERS_OFF, RELAY_OFF, SWEEP_OFF, WITHDRAWAL_ONLY, TEST_PLAN_PRICE, TEST_PLAN_TERM, TEST_PLAN_CURRENCY, TEST_PLAN_TERMS,
        TEST_PLAN_TEXTS, TEST_TRADER, RETURN_PLAN,
    ],
)
@AutoConfigureMockMvc
@Import(TestBeans::class, MovableClockBeans::class, RecordingRefundBeans::class)
class PlanEndingTest : BillingTestBase() {
    @Autowired lateinit var clock: MovableClock

    @Autowired lateinit var provider: RecordingRefundProvider

    @BeforeEach
    fun reset() {
        clock.now = PURCHASE_DAY
        provider.orders.clear()
    }

    private val oneReturn = mapOf("planKey" to "return-plan", "taxYear" to 2026, "country" to "BG")

    private val consents =
        mapOf(
            "expressRequest" to mapOf("textVersion" to "2026-12"),
            "withdrawalAcknowledgement" to mapOf("textVersion" to "2026-12"),
        )

    private fun person(): Member {
        val sub = someone()
        return Member(sub, "", tokens.user(sub))
    }

    private fun buy(
        who: Member,
        body: Map<String, Any> = mapOf("planKey" to "test-plan"),
    ): Answer = create("plan-purchases", who, body)

    private fun end(
        who: Member,
        id: String,
    ): Answer = post("plan-purchases/$id/termination", who, emptyMap<String, Any>())

    private fun later(days: Long) {
        clock.now = PURCHASE_DAY.plus(Duration.ofDays(days))
    }

    /** filing-service says the 2026 return of [who] was prepared now. */
    private fun prepared(who: Member) {
        val client = "taxfiller-filing-service"
        val filing = Member(client, "", tokens.service(client, setOf(Scopes.PLAN_PERFORMANCE_WRITE), "billing-service"))
        val body = mapOf("taxYear" to 2026, "country" to "BG", "preparedAt" to clock.now.toString())
        post("internal/accounts/${who.sub}/plan-purchases/performance", filing, body).body!!["items"].size() shouldBe 1
    }

    private fun codes(answer: Answer): List<String> = answer.body!!["errors"].map { "${it["field"].asText()} ${it["code"].asText()}" }

    private fun closing(who: Member): JsonNode = get("plan-purchases/closing-check", who).also { it.status shouldBe 200 }.body!!

    @Test
    fun `the offer says what the plan is, that the price is final with VAT, that it ends, and who sells it`() {
        val who = person()
        val body = get("plans", who).body!!
        val plan = body["items"].single { it["key"].asText() == "test-plan" }
        plan["type"].asText() shouldBe "term"
        plan["renews"].asBoolean() shouldBe false
        plan["priceIncludesVat"].asBoolean() shouldBe true
        plan["texts"]["bg"]["name"].asText() shouldBe "Примерен план"
        plan["texts"]["en"]["includes"].map { it.asText() } shouldContainExactly listOf("Example service one", "Example service two")
        plan["texts"]["en"]["vatStatement"].asText() shouldContain "including VAT"
        plan["texts"]["bg"]["termStatement"].asText() shouldContain "не се подновява"
        body["trader"]["name"].asText() shouldBe "Example Trader Ltd"
        body["trader"].has("vatNumber") shouldBe false
    }

    @Test
    fun `the plan's own terms are read at the version it is sold under, in either language`() {
        val who = person()
        get("plans/test-plan/terms/2026-12", who).body!!["text"].asText() shouldBe "Примерни условия на плана."
        get("plans/test-plan/terms/2026-12?language=en", who).body!!["text"].asText() shouldBe "Example terms of the plan."
        get("plans/test-plan/terms/2026-11", who).status shouldBe 404
        get("plans/no-plan/terms/2026-12", who).status shouldBe 404
        get("plans/test-plan/terms/2026-12?language=de", who).status shouldBe 400
    }

    @Test
    fun `a one-return plan names its return and a plan for a term names none`() {
        val who = person()
        codes(buy(who, mapOf("planKey" to "return-plan"))) shouldContainExactly listOf("taxYear required", "country required")
        codes(buy(who, oneReturn - "country")) shouldContainExactly listOf("country required")
        codes(buy(who, mapOf("planKey" to "test-plan", "taxYear" to 2026))) shouldContainExactly listOf("taxYear not_allowed")
        val bought = buy(who, oneReturn).body!!
        bought["type"].asText() shouldBe "one_return"
        bought["taxYear"].asInt() shouldBe 2026
        bought["country"].asText() shouldBe "BG"
        bought["canEnd"].asBoolean() shouldBe true
    }

    @Test
    fun `the confirmation holds everything the buyer was told and is the holder's only`() {
        val who = person()
        val bought = buy(who, oneReturn + consents)
        val stored = get("plan-purchases/${bought.id}/confirmation?language=en", who).body!!
        stored["fileName"].asText() shouldBe "contract-${bought.id}-en.txt"
        val text = stored["text"].asText()
        listOf(
            "Example Trader Ltd",
            "1 Example Street, Exampleville",
            "+359 2 000 0000",
            "Example plan for one return",
            "- One example return",
            "Return: for 2026, country BG",
            "Final price: 12.00 EUR",
            "Final price, including VAT and all fees.",
            "does not renew",
            "until 03.01.2027 inclusive",
            "Model withdrawal form",
            "I expressly ask that the service starts at once",
            "I know that I lose my right of withdrawal",
            "version 2026-12",
            "Example terms for one return.",
            "20.12.2026, 12:00",
        ).forEach { text shouldContain it }
        listOf("{{", "VAT number", "null").forEach { text shouldNotContain it }
        val bulgarian = get("plan-purchases/${bought.id}/confirmation", who).body!!["text"].asText()
        bulgarian shouldContain "Изрично искам услугата да започне веднага"
        bulgarian shouldContain "Крайна цена: 12.00 EUR"
        get("plan-purchases/${bought.id}/confirmation", person()).status shouldBe 404

        val plain = get("plan-purchases/${buy(who).id}/confirmation?language=en", who).body!!["text"].asText()
        plain shouldContain "when the period of the plan ends"
        listOf("With the order you stated", "Return: for").forEach { plain shouldNotContain it }
    }

    @Test
    fun `the purchase event carries what was sold and by whom, never the price`() {
        val who = person()
        val bought = buy(who, oneReturn)
        val event = outboxWhere(PlanEventSubjects.PURCHASED, "purchaseId", bought.id).single()
        event["texts"]["bg"]["name"].asText() shouldBe "Примерен план за една декларация"
        event["trader"]["email"].asText() shouldBe "plans@example.test"
        event["taxYear"].asInt() shouldBe 2026
        event.toString() shouldNotContain "12.00"
    }

    @Test
    fun `ending a plan for a term refunds the unused days, once, and is announced without the amount`() {
        val who = person()
        val bought = buy(who, mapOf("planKey" to "test-plan") + consents)
        later(100)
        val ended = end(who, bought.id)
        ended.status shouldBe 200
        ended.body!!["status"].asText() shouldBe "ended"
        ended.body["canEnd"].asBoolean() shouldBe false
        ended.body["ending"]["refund"]["amount"].asText() shouldBe "20.00"
        ended.body["ending"]["refundStatus"].asText() shouldBe "owed"
        later(120)
        end(who, bought.id).body shouldBe ended.body
        provider.orders.size shouldBe 1
        val event = outboxWhere(PlanEventSubjects.ENDED, "purchaseId", bought.id).single()
        event["refundDue"].asBoolean() shouldBe true
        event["endedAt"].asText() shouldBe ended.body["ending"]["endedAt"].asText()
        event.toString() shouldNotContain "20.00"
        post("plan-purchases/${bought.id}/withdrawal", who, WITHDRAWAL_STATEMENT).code shouldBe "plan_ended"
    }

    @Test
    fun `within the withdrawal period ending pays back no less than a withdrawal, and after the term nothing`() {
        val who = person()
        val fresh = buy(who)
        later(3)
        end(who, fresh.id).body!!["ending"]["refund"]["amount"].asText() shouldBe "30.00"
        val served = buy(who, mapOf("planKey" to "test-plan") + consents)
        later(304)
        end(who, served.id).body!!["ending"]["refund"]["amount"].asText() shouldBe "0.00"
        outboxWhere(PlanEventSubjects.ENDED, "purchaseId", served.id).single()["refundDue"].asBoolean() shouldBe false
    }

    @Test
    fun `a one-return plan refunds the whole price until its return is prepared, then nothing`() {
        val who = person()
        val unused = buy(who, oneReturn + ("taxYear" to 2025) + consents)
        val used = buy(who, oneReturn + consents)
        later(1)
        prepared(who)
        later(200)
        end(who, unused.id).body!!["ending"]["refund"]["amount"].asText() shouldBe "12.00"
        end(who, used.id).body!!["ending"].let {
            it["refund"]["amount"].asText() shouldBe "0.00"
            it.has("refundStatus") shouldBe false
        }
    }

    @Test
    fun `only the holder ends a contract, in person, and not one withdrawn from`() {
        val who = person()
        val bought = buy(who)
        end(person(), bought.id).status shouldBe 404
        val delegated = Member(who.sub, "", tokens.delegated(who.sub, someone(), setOf("case:read"), setOf(2026)))
        end(delegated, bought.id).status shouldBe 403
        get("plan-purchases/closing-check", delegated).status shouldBe 403
        get("plan-purchases/${bought.id}/confirmation", delegated).status shouldBe 403
        post("plan-purchases/${bought.id}/withdrawal", who, WITHDRAWAL_STATEMENT).status shouldBe 200
        end(who, bought.id).code shouldBe "plan_withdrawn"
    }

    @Test
    fun `the check before a deletion lists what runs, what each way pays back and what is still owed`() {
        val who = person()
        closing(who).let {
            it["items"].size() shouldBe 0
            it["activePlans"].asBoolean() shouldBe false
            it["refundWaiting"].asBoolean() shouldBe false
        }
        val bought = buy(who, mapOf("planKey" to "test-plan") + consents)
        later(10)
        val item = closing(who)["items"].single()
        item["canWithdraw"].asBoolean() shouldBe true
        item["canEnd"].asBoolean() shouldBe true
        item["refundIfWithdrawn"]["amount"].asText() shouldBe "29.00"
        item["refundIfEnded"]["amount"].asText() shouldBe "29.00"
        later(20)
        closing(who)["items"].single().let {
            it["canWithdraw"].asBoolean() shouldBe false
            it.has("refundIfWithdrawn") shouldBe false
            it["refundIfEnded"]["amount"].asText() shouldBe "28.00"
        }
        end(who, bought.id).status shouldBe 200
        closing(who).let {
            it["activePlans"].asBoolean() shouldBe false
            it["refundWaiting"].asBoolean() shouldBe true
            it["items"].single()["status"].asText() shouldBe "ended"
        }
        val later = buy(who, mapOf("planKey" to "test-plan") + consents)
        clock.now = clock.now.plus(Duration.ofDays(301))
        closing(who)["items"].map { it["id"].asText() }.contains(later.id) shouldBe false
    }
}
