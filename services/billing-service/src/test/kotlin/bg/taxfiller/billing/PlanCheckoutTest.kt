package bg.taxfiller.billing

import bg.taxfiller.billing.client.ManualRefundProvider
import bg.taxfiller.billing.model.NoRefundOwedException
import bg.taxfiller.billing.model.PlanPurchaseView
import bg.taxfiller.billing.model.PlanRefund
import bg.taxfiller.billing.model.PlanWithdrawnException
import bg.taxfiller.billing.model.RefundOrder
import bg.taxfiller.billing.model.RefundProvider
import bg.taxfiller.billing.model.ValidationFailedException
import bg.taxfiller.billing.service.PlanPurchaseService
import bg.taxfiller.billing.service.PlanRefundService
import bg.taxfiller.web.NotFoundException
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Import
import org.springframework.context.annotation.Primary
import java.math.BigDecimal
import java.time.Duration
import java.time.Instant
import java.util.UUID

/** A short made-up plan: 7.00 EUR for 7 days, so its term can be served in full within the withdrawal period. */
private const val SHORT_PRICE = "taxfiller.billing.plans.catalogue.short-plan.price=7.00"
private const val SHORT_CURRENCY = "taxfiller.billing.plans.catalogue.short-plan.currency=EUR"
private const val SHORT_TERM = "taxfiller.billing.plans.catalogue.short-plan.term-days=7"
private const val SHORT_TERMS = "taxfiller.billing.plans.catalogue.short-plan.terms-version=2026-12"
private const val SHORT_TEXTS = """
taxfiller.billing.plans.catalogue.short-plan.type=term
taxfiller.billing.plans.catalogue.short-plan.renewal=ends
taxfiller.billing.plans.catalogue.short-plan.texts.bg.name=Примерен
taxfiller.billing.plans.catalogue.short-plan.texts.bg.includes=Примерна услуга
taxfiller.billing.plans.catalogue.short-plan.texts.bg.vat-statement=Крайна цена с ДДС.
taxfiller.billing.plans.catalogue.short-plan.texts.bg.term-statement=Не се подновява.
taxfiller.billing.plans.catalogue.short-plan.texts.bg.terms=Примерни условия.
taxfiller.billing.plans.catalogue.short-plan.texts.en.name=Example
taxfiller.billing.plans.catalogue.short-plan.texts.en.includes=Example service
taxfiller.billing.plans.catalogue.short-plan.texts.en.vat-statement=Final price with VAT.
taxfiller.billing.plans.catalogue.short-plan.texts.en.term-statement=Does not renew.
taxfiller.billing.plans.catalogue.short-plan.texts.en.terms=Example terms.
"""

/** A plan priced in leva: not on offer in 2026 (the euro's first year), so never charged in another currency. */
private const val LEVA_PRICE = "taxfiller.billing.plans.catalogue.leva-plan.price=10.00"
private const val LEVA_CURRENCY = "taxfiller.billing.plans.catalogue.leva-plan.currency=BGN"
private const val LEVA_TERMS = "taxfiller.billing.plans.catalogue.leva-plan.terms-version=2025-01"
private const val LEVA_TEXTS = """
taxfiller.billing.plans.catalogue.leva-plan.type=term
taxfiller.billing.plans.catalogue.leva-plan.renewal=ends
taxfiller.billing.plans.catalogue.leva-plan.texts.bg.name=Примерен
taxfiller.billing.plans.catalogue.leva-plan.texts.bg.includes=Примерна услуга
taxfiller.billing.plans.catalogue.leva-plan.texts.bg.vat-statement=Крайна цена с ДДС.
taxfiller.billing.plans.catalogue.leva-plan.texts.bg.term-statement=Не се подновява.
taxfiller.billing.plans.catalogue.leva-plan.texts.bg.terms=Примерни условия.
taxfiller.billing.plans.catalogue.leva-plan.texts.en.name=Example
taxfiller.billing.plans.catalogue.leva-plan.texts.en.includes=Example service
taxfiller.billing.plans.catalogue.leva-plan.texts.en.vat-statement=Final price with VAT.
taxfiller.billing.plans.catalogue.leva-plan.texts.en.term-statement=Does not renew.
taxfiller.billing.plans.catalogue.leva-plan.texts.en.terms=Example terms.
"""

/** The manual provider, with every order it was given kept for the tests. */
class RecordingRefundProvider : RefundProvider {
    val orders = mutableListOf<RefundOrder>()
    private val manual = ManualRefundProvider()

    override fun refund(order: RefundOrder): PlanRefund {
        orders += order
        return manual.refund(order)
    }
}

@TestConfiguration
class RecordingRefundBeans {
    @Bean
    @Primary
    fun recordingRefundProvider(): RecordingRefundProvider = RecordingRefundProvider()
}

/**
 * V31: the plan catalogue from configuration, the price taken from it (never the caller), the plan's terms version,
 * the end of the right of withdrawal on full performance after an early start (ЗЗП чл. 57, т. 1 `[verify]`) and
 * paying the refund back through the refund port (today: owed, paid by hand).
 */
@SpringBootTest(
    properties = [
        CONSUMERS_OFF, RELAY_OFF, SWEEP_OFF, WITHDRAWAL_ONLY, TEST_PLAN_PRICE, TEST_PLAN_TERM, TEST_PLAN_CURRENCY, TEST_PLAN_TERMS,
        TEST_PLAN_TEXTS, TEST_TRADER,
        SHORT_PRICE, SHORT_CURRENCY, SHORT_TERM, SHORT_TERMS, LEVA_PRICE, LEVA_CURRENCY, LEVA_TERMS,
        SHORT_TEXTS, LEVA_TEXTS, RETURN_PLAN,
    ],
)
@AutoConfigureMockMvc
@Import(TestBeans::class, MovableClockBeans::class, RecordingRefundBeans::class)
class PlanCheckoutTest : BillingTestBase() {
    @Autowired lateinit var clock: MovableClock

    @Autowired lateinit var plans: PlanPurchaseService

    @Autowired lateinit var refunds: PlanRefundService

    @Autowired lateinit var provider: RecordingRefundProvider

    @BeforeEach
    fun reset() {
        clock.now = PURCHASE_DAY
        provider.orders.clear()
    }

    private fun person(): Member {
        val sub = someone()
        return Member(sub, "", tokens.user(sub))
    }

    private fun early(plan: String) =
        mapOf(
            "planKey" to plan,
            "expressRequest" to mapOf("textVersion" to "2026-12"),
            "withdrawalAcknowledgement" to mapOf("textVersion" to "2026-12"),
        )

    /** The one-return plan for 2026 in Bulgaria. */
    private val oneReturn = mapOf("planKey" to "return-plan", "taxYear" to 2026, "country" to "BG")

    private fun buy(
        who: Member,
        body: Map<String, Any>,
    ): Answer = create("plan-purchases", who, body)

    private fun withdraw(
        who: Member,
        id: String,
    ): Answer = post("plan-purchases/$id/withdrawal", who, WITHDRAWAL_STATEMENT)

    private fun refundOf(view: PlanPurchaseView): PlanRefund = view.purchase.withdrawal!!.refundState!!

    /** One column of purchase [id], read in [who]'s account (row-level security). */
    private fun <T : Any> column(
        who: Member,
        id: String,
        name: String,
        type: Class<T>,
    ): T =
        inFirm(who.sub) {
            jdbc
                .sql("select $name from plan_purchase where id = ?::uuid")
                .param(id)
                .query(type)
                .single()
        }

    private fun later(days: Long) {
        clock.now = PURCHASE_DAY.plus(Duration.ofDays(days))
    }

    @Test
    fun `the catalogue lists the plans on offer this year with price, term and terms version`() {
        val items = get("plans", person()).body!!["items"].toList()
        items.map { it["key"].asText() } shouldContainExactly listOf("return-plan", "short-plan", "test-plan")
        val plan = items.single { it["key"].asText() == "test-plan" }
        plan["price"]["amount"].asText() shouldBe "30.00"
        plan["price"]["currency"].asText() shouldBe "EUR"
        plan["termDays"].asLong() shouldBe 300
        plan["termsVersion"].asText() shouldBe "2026-12"
    }

    @Test
    fun `a plan priced in another currency than this year's is neither listed nor sold`() {
        val who = person()
        buy(who, mapOf("planKey" to "leva-plan")).let {
            it.status shouldBe 400
            it.body!!["errors"][0]["code"].asText() shouldBe "unknown_plan"
        }
        get("plan-purchases", who).body!!["items"].toList().shouldBeEmpty()
    }

    @Test
    fun `the price is the catalogue's, whatever the caller sends, and the terms version is recorded`() {
        val who = person()
        val bought = buy(who, mapOf("planKey" to "test-plan", "price" to mapOf("amount" to "0.01", "currency" to "BGN")))
        bought.status shouldBe 201
        bought.body!!["price"]["amount"].asText() shouldBe "30.00"
        bought.body!!["price"]["currency"].asText() shouldBe "EUR"
        bought.body!!["termsVersion"].asText() shouldBe "2026-12"
        column(who, bought.id, "price", BigDecimal::class.java) shouldBe BigDecimal("30.00")
    }

    @Test
    fun `with no payment provider for plans a purchase carries no payment and has no checkout`() {
        val who = person()
        val bought = buy(who, mapOf("planKey" to "test-plan"))
        bought.body!!.has("payment") shouldBe false
        post("plan-purchases/${bought.id}/checkout", who, emptyMap<String, Any>()).status shouldBe 404
        get("plans", who).body!!["takesPayment"].asBoolean() shouldBe false
    }

    @Test
    fun `terms shown at another version than the plan's are refused and nothing is bought`() {
        val who = person()
        buy(who, mapOf("planKey" to "test-plan", "termsVersion" to "2026-11")).let {
            it.status shouldBe 409
            it.code shouldBe "plan_terms_changed"
        }
        get("plan-purchases", who).body!!["items"].toList().shouldBeEmpty()
        buy(who, mapOf("planKey" to "test-plan", "termsVersion" to "2026-12")).status shouldBe 201
    }

    @Test
    fun `after an early start the term served in full ends the right of withdrawal`() {
        val who = person()
        val inTime = buy(who, early("short-plan"))
        val tooLate = buy(who, early("short-plan"))
        clock.now = PURCHASE_DAY.plus(Duration.ofDays(7)).minusSeconds(1)
        withdraw(who, inTime.id).status shouldBe 200
        clock.now = PURCHASE_DAY.plus(Duration.ofDays(7))
        withdraw(who, tooLate.id).let {
            it.status shouldBe 409
            it.code shouldBe "withdrawal_right_ended"
        }
        val item = get("plan-purchases", who).body!!["items"].single { it["id"].asText() == tooLate.id }
        item["canWithdraw"].asBoolean() shouldBe false
        item["status"].asText() shouldBe "active"
        item["performedAt"].asText() shouldBe "2026-12-27T10:00:00Z"
    }

    @Test
    fun `without an early start full performance does not end the right, and the whole price comes back`() {
        val who = person()
        val bought = buy(who, oneReturn)
        later(2)
        plans.markPerformed(UUID.fromString(who.sub), UUID.fromString(bought.id), "taxfiller-test-service")
        get("plan-purchases", who).body!!["items"][0]["canWithdraw"].asBoolean() shouldBe true
        withdraw(who, bought.id).body!!["withdrawal"]["refund"]["amount"].asText() shouldBe "12.00"
    }

    @Test
    fun `a service call marking the plan performed ends the right after an early start, once`() {
        val who = person()
        val holder = UUID.fromString(who.sub)
        val bought = buy(who, early("return-plan") + oneReturn)
        val id = UUID.fromString(bought.id)
        later(1)
        plans.markPerformed(holder, id, "taxfiller-test-service").canWithdraw shouldBe false
        later(2)
        plans.markPerformed(holder, id, "another-client").purchase.performedAt shouldBe PURCHASE_DAY.plus(Duration.ofDays(1))
        withdraw(who, bought.id).code shouldBe "withdrawal_right_ended"
        column(who, bought.id, "performed_by", String::class.java) shouldBe "taxfiller-test-service"
        shouldThrow<NotFoundException> { plans.markPerformed(UUID.fromString(someone()), id, "taxfiller-test-service") }
    }

    @Test
    fun `a withdrawn purchase is not marked performed`() {
        val who = person()
        val bought = buy(who, mapOf("planKey" to "test-plan"))
        withdraw(who, bought.id).status shouldBe 200
        shouldThrow<PlanWithdrawnException> {
            plans.markPerformed(UUID.fromString(who.sub), UUID.fromString(bought.id), "taxfiller-test-service")
        }
    }

    @Test
    fun `a refund goes to the refund provider and stays owed until it is recorded as paid by hand`() {
        val who = person()
        val bought = buy(who, early("short-plan"))
        later(3)
        val withdrawn = withdraw(who, bought.id).body!!["withdrawal"]
        // 7.00 less 3 of 7 days served (3.00) comes back
        withdrawn["refund"]["amount"].asText() shouldBe "4.00"
        withdrawn["refundStatus"].asText() shouldBe "owed"
        withdrawn.has("refundPaidAt") shouldBe false
        provider.orders.single().let {
            it.purchaseId.toString() shouldBe bought.id
            it.holderId.toString() shouldBe who.sub
            it.amount shouldBe BigDecimal("4.00")
            it.currency shouldBe "EUR"
        }

        later(5)
        val holder = UUID.fromString(who.sub)
        val id = UUID.fromString(bought.id)
        refundOf(refunds.markPaid(holder, id, "TRF-2027-0001", "staff-test")).status shouldBe PlanRefund.PAID
        later(6)
        refundOf(refunds.markPaid(holder, id, "TRF-OTHER", "staff-other")).reference shouldBe "TRF-2027-0001"
        val paid = get("plan-purchases", who).body!!["items"][0]["withdrawal"]
        paid["refundStatus"].asText() shouldBe "paid"
        paid["refundPaidAt"].asText() shouldBe "2026-12-25T10:00:00Z"
        column(who, bought.id, "refund_settled_by", String::class.java) shouldBe "staff-test"
    }

    @Test
    fun `nothing to pay back means no order to the provider and nothing to mark paid`() {
        val who = person()
        val holder = UUID.fromString(who.sub)
        val active = buy(who, mapOf("planKey" to "test-plan"))
        shouldThrow<NoRefundOwedException> { refunds.markPaid(holder, UUID.fromString(active.id), "TRF-1", "staff-test") }
        shouldThrow<ValidationFailedException> { refunds.markPaid(holder, UUID.fromString(active.id), "has spaces", "staff-test") }

        // served all but a second of its 7 days: 7.00 x 604799 / 604800 rounds to 7.00 used, so 0.00 comes back
        val served = buy(who, early("short-plan"))
        clock.now = PURCHASE_DAY.plus(Duration.ofDays(7)).minusSeconds(1)
        val withdrawal = withdraw(who, served.id).body!!["withdrawal"]
        withdrawal["refund"]["amount"].asText() shouldBe "0.00"
        withdrawal.has("refundStatus") shouldBe false
        provider.orders.shouldBeEmpty()
        shouldThrow<NoRefundOwedException> { refunds.markPaid(holder, UUID.fromString(served.id), "TRF-2", "staff-test") }
    }

    @Test
    fun `an accountant acting for the person cannot read the catalogue (in person only)`() {
        val owner = person()
        val delegated = Member(owner.sub, "", tokens.delegated(owner.sub, someone(), setOf("case:read"), setOf(2026)))
        get("plans", delegated).status shouldBe 403
        get("plans", owner).status shouldBe 200
    }

    @Test
    fun `the period's end in Sofia time still closes the function before the term is served`() {
        val who = person()
        val bought = buy(who, early("test-plan"))
        clock.now = Instant.parse("2027-01-03T22:00:00Z")
        withdraw(who, bought.id).code shouldBe "withdrawal_period_over"
    }
}
