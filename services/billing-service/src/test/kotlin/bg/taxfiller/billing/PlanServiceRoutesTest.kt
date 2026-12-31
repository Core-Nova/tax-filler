package bg.taxfiller.billing

import bg.taxfiller.security.Role
import bg.taxfiller.security.Scopes
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import java.time.Duration
import java.time.Instant

/**
 * V37: the service-call route that marks a person's paid plan performed in full (filing-service's client token with
 * `plan-performance:write` only) and the staff route that records a withdrawal's refund paid by hand (`plans.refunds`,
 * ADMIN). Made-up plans, random ids and made-up payment references only.
 */
@SpringBootTest(
    properties = [
        CONSUMERS_OFF, RELAY_OFF, SWEEP_OFF, WITHDRAWAL_ONLY, TEST_PLAN_PRICE, TEST_PLAN_TERM, TEST_PLAN_CURRENCY, TEST_PLAN_TERMS,
        TEST_PLAN_TEXTS, TEST_TRADER,
        RETURN_PLAN,
    ],
)
@AutoConfigureMockMvc
@Import(TestBeans::class, MovableClockBeans::class, RecordingRefundBeans::class)
class PlanServiceRoutesTest : BillingTestBase() {
    @Autowired lateinit var clock: MovableClock

    @BeforeEach
    fun reset() {
        clock.now = PURCHASE_DAY
    }

    private fun person(): Member {
        val sub = someone()
        return Member(sub, "", tokens.user(sub))
    }

    /** The one-return plan for 2026 in Bulgaria, with an early start: what a prepared return performs. */
    private fun early(plan: Map<String, Any> = RETURN_2026) =
        plan +
            mapOf(
                "expressRequest" to mapOf("textVersion" to "2026-12"),
                "withdrawalAcknowledgement" to mapOf("textVersion" to "2026-12"),
            )

    private fun filing(
        scope: String = Scopes.PLAN_PERFORMANCE_WRITE,
        target: String = "billing-service",
    ): Member = Member(FILING, "", tokens.service(FILING, setOf(scope), target))

    private fun admin(sub: String = someone()): Member = Member(sub, "", tokens.user(sub, setOf(Role.ADMIN)))

    private fun perform(
        caller: Member,
        account: String,
        id: String,
    ): Answer = post("internal/accounts/$account/plan-purchases/$id/performance", caller, emptyMap<String, Any>())

    private fun recordPaid(
        caller: Member,
        account: String,
        id: String,
        reference: String,
    ): Answer = post("admin/accounts/$account/plan-purchases/$id/refund-payment", caller, mapOf("reference" to reference))

    private fun withdraw(
        who: Member,
        id: String,
    ): Answer = post("plan-purchases/$id/withdrawal", who, WITHDRAWAL_STATEMENT)

    private fun performedBy(
        who: Member,
        id: String,
    ): String? =
        inFirm(who.sub) {
            jdbc
                .sql("select performed_by from plan_purchase where id = ?::uuid")
                .param(id)
                .query(String::class.java)
                .optional()
                .orElse(null)
        }

    @Test
    fun `filing-service marks a plan performed after an early start, which ends the right, once`() {
        val who = person()
        val bought = create("plan-purchases", who, early())
        clock.now = PURCHASE_DAY.plus(Duration.ofDays(1))
        perform(filing(), who.sub, bought.id).let {
            it.status shouldBe 200
            it.body!!["id"].asText() shouldBe bought.id
            it.body!!["performedAt"].asText() shouldBe "2026-12-21T10:00:00Z"
            it.body!!["withdrawalRightEnded"].asBoolean() shouldBe true
            it.body!!.has("price") shouldBe false
        }
        clock.now = PURCHASE_DAY.plus(Duration.ofDays(2))
        perform(filing(), who.sub, bought.id).body!!["performedAt"].asText() shouldBe "2026-12-21T10:00:00Z"
        performedBy(who, bought.id) shouldBe FILING
        withdraw(who, bought.id).code shouldBe "withdrawal_right_ended"
    }

    @Test
    fun `without an early start the mark leaves the right of withdrawal as it was`() {
        val who = person()
        val bought = create("plan-purchases", who, RETURN_2026)
        perform(filing(), who.sub, bought.id).body!!["withdrawalRightEnded"].asBoolean() shouldBe false
        get("plan-purchases", who).body!!["items"][0]["canWithdraw"].asBoolean() shouldBe true
    }

    @Test
    fun `only a client token for billing-service with the scope marks a plan performed`() {
        val who = person()
        val bought = create("plan-purchases", who, early())
        perform(who, who.sub, bought.id).status shouldBe 403
        perform(admin(), who.sub, bought.id).status shouldBe 403
        perform(filing(scope = Scopes.DEADLINES_READ), who.sub, bought.id).status shouldBe 403
        perform(filing(target = "tax-engine"), who.sub, bought.id).status shouldBe 401
        performedBy(who, bought.id) shouldBe null
    }

    @Test
    fun `a withdrawn purchase is not marked performed and another account's purchase is not found`() {
        val who = person()
        val bought = create("plan-purchases", who, mapOf("planKey" to "test-plan"))
        perform(filing(), someone(), bought.id).status shouldBe 404
        withdraw(who, bought.id).status shouldBe 200
        perform(filing(), who.sub, bought.id).let {
            it.status shouldBe 409
            it.code shouldBe "plan_withdrawn"
        }
    }

    @Test
    fun `staff record an owed refund paid by hand, once, with a decision record`() {
        val who = person()
        val bought = create("plan-purchases", who, mapOf("planKey" to "test-plan"))
        withdraw(who, bought.id).body!!["withdrawal"]["refundStatus"].asText() shouldBe "owed"
        val staff = admin()
        clock.now = PURCHASE_DAY.plus(Duration.ofDays(3))
        recordPaid(staff, who.sub, bought.id, "TRF-2027-0001").let {
            it.status shouldBe 200
            it.body!!["withdrawal"]["refundStatus"].asText() shouldBe "paid"
            it.body!!["withdrawal"]["refundPaidAt"].asText() shouldBe "2026-12-23T10:00:00Z"
        }
        clock.now = PURCHASE_DAY.plus(Duration.ofDays(4))
        recordPaid(admin(), who.sub, bought.id, "TRF-OTHER").body!!["withdrawal"]["refundPaidAt"].asText() shouldBe
            "2026-12-23T10:00:00Z"
        inFirm(who.sub) {
            jdbc
                .sql("select refund_settled_by || ' ' || refund_reference from plan_purchase where id = ?::uuid")
                .param(bought.id)
                .query(String::class.java)
                .single()
        } shouldBe "${staff.sub} TRF-2027-0001"
        val records = outboxWhere("audit.decision.v1", "permission", "plans.refunds").filter { it["subject"].asText() == staff.sub }
        records.map { it["result"].asText() } shouldBe listOf("allow")
    }

    @Test
    fun `only staff with the permission record a refund paid`() {
        val who = person()
        val bought = create("plan-purchases", who, mapOf("planKey" to "test-plan"))
        withdraw(who, bought.id).status shouldBe 200
        recordPaid(who, who.sub, bought.id, "TRF-1").status shouldBe 403
        val support = someone()
        recordPaid(Member(support, "", tokens.user(support, setOf(Role.SUPPORT))), who.sub, bought.id, "TRF-1").status shouldBe 403
        recordPaid(filing(), who.sub, bought.id, "TRF-1").status shouldBe 403
        get("plan-purchases", who).body!!["items"][0]["withdrawal"]["refundStatus"].asText() shouldBe "owed"
    }

    @Test
    fun `a refund not owed, a bad reference and another account are refused`() {
        val who = person()
        val active = create("plan-purchases", who, mapOf("planKey" to "test-plan"))
        recordPaid(admin(), who.sub, active.id, "TRF-1").let {
            it.status shouldBe 409
            it.code shouldBe "no_refund_owed"
        }
        withdraw(who, active.id).status shouldBe 200
        recordPaid(admin(), who.sub, active.id, "has spaces").status shouldBe 400
        recordPaid(admin(), someone(), active.id, "TRF-1").status shouldBe 404
        get("plan-purchases", who).body!!["items"][0]["withdrawal"]["refundStatus"].asText() shouldBe "owed"
    }

    private fun prepared(
        caller: Member,
        account: String,
        at: Instant,
    ): Answer =
        post(
            "internal/accounts/$account/plan-purchases/performance",
            caller,
            mapOf("taxYear" to 2026, "country" to "BG", "preparedAt" to at.toString()),
        )

    @Test
    fun `a prepared return marks the account's covering plan performed, once, and never another account's`() {
        val who = person()
        val other = person()
        val bought = create("plan-purchases", who, early())
        val others = create("plan-purchases", other, early())
        clock.now = PURCHASE_DAY.plus(Duration.ofDays(1))
        prepared(filing(), who.sub, clock.now).let {
            it.status shouldBe 200
            val item = it.body!!["items"].single()
            item["id"].asText() shouldBe bought.id
            item["performedAt"].asText() shouldBe "2026-12-21T10:00:00Z"
            item["withdrawalRightEnded"].asBoolean() shouldBe true
            item.has("price") shouldBe false
        }
        clock.now = PURCHASE_DAY.plus(Duration.ofDays(2))
        prepared(filing(), who.sub, clock.now).body!!["items"].single()["performedAt"].asText() shouldBe "2026-12-21T10:00:00Z"
        performedBy(who, bought.id) shouldBe FILING
        performedBy(other, others.id) shouldBe null
        withdraw(who, bought.id).code shouldBe "withdrawal_right_ended"
        withdraw(other, others.id).status shouldBe 200
    }

    @Test
    fun `no covering purchase is an empty answer, and a withdrawn or later purchase is not marked`() {
        prepared(filing(), someone(), PURCHASE_DAY).let {
            it.status shouldBe 200
            it.body!!["items"].size() shouldBe 0
        }
        val who = person()
        val withdrawn = create("plan-purchases", who, RETURN_2026)
        withdraw(who, withdrawn.id).status shouldBe 200
        prepared(filing(), who.sub, PURCHASE_DAY).body!!["items"].size() shouldBe 0
        val later = create("plan-purchases", who, early())
        prepared(filing(), who.sub, PURCHASE_DAY.minusSeconds(60)).body!!["items"].size() shouldBe 0
        performedBy(who, withdrawn.id) shouldBe null
        performedBy(who, later.id) shouldBe null
    }

    @Test
    fun `only filing's client token marks plans for a prepared return, and a bad body is 400`() {
        val who = person()
        val bought = create("plan-purchases", who, early())
        prepared(who, who.sub, PURCHASE_DAY).status shouldBe 403
        prepared(filing(scope = Scopes.DEADLINES_READ), who.sub, PURCHASE_DAY).status shouldBe 403
        prepared(filing(target = "tax-engine"), who.sub, PURCHASE_DAY).status shouldBe 401
        val bad = mapOf("taxYear" to 2026, "country" to "bg", "preparedAt" to PURCHASE_DAY.toString())
        post("internal/accounts/${who.sub}/plan-purchases/performance", filing(), bad).status shouldBe 400
        performedBy(who, bought.id) shouldBe null
    }

    @Test
    fun `a return performs only the one-return plan for its own year and country, never a plan for a term (V42)`() {
        val who = person()
        val term = create("plan-purchases", who, early(mapOf("planKey" to "test-plan")))
        val otherYear = create("plan-purchases", who, early(RETURN_2026 + ("taxYear" to 2025)))
        val otherCountry = create("plan-purchases", who, early(RETURN_2026 + ("country" to "XT")))
        prepared(filing(), who.sub, PURCHASE_DAY).body!!["items"].size() shouldBe 0
        perform(filing(), who.sub, term.id).let {
            it.status shouldBe 409
            it.code shouldBe "plan_ends_with_term"
        }
        val rows = get("plan-purchases", who).body!!["items"].associateBy { it["id"].asText() }
        listOf(term, otherYear, otherCountry).forEach { rows.getValue(it.id)["canWithdraw"].asBoolean() shouldBe true }
        withdraw(who, otherYear.id).body!!["withdrawal"]["refund"]["amount"].asText() shouldBe "12.00"
    }

    private companion object {
        const val FILING = "taxfiller-filing-service"
        val RETURN_2026: Map<String, Any> = mapOf("planKey" to "return-plan", "taxYear" to 2026, "country" to "BG")
    }
}
