package bg.taxfiller.billing

import bg.taxfiller.security.Role
import bg.taxfiller.security.Scopes
import com.fasterxml.jackson.databind.JsonNode
import io.kotest.matchers.collections.shouldContainAll
import io.kotest.matchers.collections.shouldNotContain
import io.kotest.matchers.shouldBe
import io.kotest.matchers.shouldNotBe
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import java.time.Duration

/**
 * V40: what staff read before recording a refund paid by hand: one account's purchases and every account's refunds
 * still waiting (`plans.refunds`, ADMIN). Ids, amounts, currency, dates and statuses only; row-level security opens
 * the waiting list read-only and for waiting refunds only. Made-up plans, random ids and made-up references only.
 */
@SpringBootTest(
    properties = [
        CONSUMERS_OFF, RELAY_OFF, SWEEP_OFF, WITHDRAWAL_ONLY, TEST_PLAN_PRICE, TEST_PLAN_TERM, TEST_PLAN_CURRENCY, TEST_PLAN_TERMS,
        TEST_PLAN_TEXTS, TEST_TRADER,
    ],
)
@AutoConfigureMockMvc
@Import(TestBeans::class, MovableClockBeans::class)
class PlanRefundListTest : BillingTestBase() {
    @Autowired lateinit var clock: MovableClock

    @BeforeEach
    fun reset() {
        clock.now = PURCHASE_DAY
    }

    private fun person(): Member {
        val sub = someone()
        return Member(sub, "", tokens.user(sub))
    }

    private fun staff(role: Role = Role.ADMIN): Member {
        val sub = someone()
        return Member(sub, "", tokens.user(sub, setOf(role)))
    }

    private fun buy(who: Member): Answer = create("plan-purchases", who, mapOf("planKey" to "test-plan"))

    private fun withdraw(
        who: Member,
        id: String,
    ): Answer = post("plan-purchases/$id/withdrawal", who, WITHDRAWAL_STATEMENT)

    private fun recordPaid(
        account: String,
        id: String,
    ): Answer = post("admin/accounts/$account/plan-purchases/$id/refund-payment", staff(), mapOf("reference" to "TRF-2027-0001"))

    private fun ids(page: Answer): List<String> = page.body!!["items"].map { it["id"].asText() }

    /** Every page of the waiting list, followed by its cursor. */
    private fun allWaiting(): List<JsonNode> {
        val items = mutableListOf<JsonNode>()
        var cursor: String? = null
        do {
            val page = get("admin/plan-refunds?limit=100" + (cursor?.let { "&cursor=$it" } ?: ""), staff())
            page.status shouldBe 200
            items.addAll(page.body!!["items"])
            cursor = page.body!!["nextCursor"].takeUnless { it.isNull }?.asText()
        } while (cursor != null)
        return items
    }

    @Test
    fun `staff read one account's purchases with the refund, and nothing personal`() {
        val who = person()
        val active = buy(who)
        clock.now = PURCHASE_DAY.plus(Duration.ofDays(1))
        val withdrawn = buy(who)
        withdraw(who, withdrawn.id).status shouldBe 200
        val page = get("admin/accounts/${who.sub}/plan-purchases", staff())
        page.status shouldBe 200
        ids(page) shouldBe listOf(withdrawn.id, active.id)
        page.body!!["nextCursor"].isNull shouldBe true
        val owed = page.body!!["items"][0]
        owed["accountId"].asText() shouldBe who.sub
        owed["planKey"].asText() shouldBe "test-plan"
        owed["price"]["amount"].asText() shouldBe "30.00"
        owed["price"]["currency"].asText() shouldBe "EUR"
        owed["status"].asText() shouldBe "withdrawn"
        owed["withdrawnAt"].asText() shouldBe "2026-12-21T10:00:00Z"
        owed["refund"]["amount"].asText() shouldBe "30.00"
        owed["refundStatus"].asText() shouldBe "owed"
        owed.has("refundPaidAt") shouldBe false
        page.body!!["items"][1].has("refund") shouldBe false
        val fields = owed.fieldNames().asSequence().toList()
        fields shouldBe listOf("id", "accountId", "planKey", "price", "status", "concludedAt", "withdrawnAt", "refund", "refundStatus")
    }

    @Test
    fun `a paid refund shows when and under which reference, and leaves the waiting list`() {
        val who = person()
        val bought = buy(who)
        withdraw(who, bought.id).status shouldBe 200
        allWaiting().map { it["id"].asText() } shouldContainAll listOf(bought.id)
        clock.now = PURCHASE_DAY.plus(Duration.ofDays(2))
        recordPaid(who.sub, bought.id).status shouldBe 200
        val item = get("admin/accounts/${who.sub}/plan-purchases", staff()).body!!["items"][0]
        item["refundStatus"].asText() shouldBe "paid"
        item["refundPaidAt"].asText() shouldBe "2026-12-22T10:00:00Z"
        item["refundReference"].asText() shouldBe "TRF-2027-0001"
        allWaiting().map { it["id"].asText() } shouldNotContain bought.id
    }

    @Test
    fun `the waiting list holds every account's owed refunds, oldest first, and no active purchase`() {
        val first = person()
        val second = person()
        val firstBought = buy(first)
        val secondBought = buy(second)
        val stillActive = buy(second)
        withdraw(second, secondBought.id).status shouldBe 200
        clock.now = PURCHASE_DAY.plus(Duration.ofDays(1))
        withdraw(first, firstBought.id).status shouldBe 200
        val waiting = allWaiting()
        val ours = waiting.map { it["id"].asText() }.filter { it in setOf(firstBought.id, secondBought.id, stillActive.id) }
        ours shouldBe listOf(secondBought.id, firstBought.id)
        waiting.first { it["id"].asText() == firstBought.id }["accountId"].asText() shouldBe first.sub
        waiting.forEach { it["refundStatus"].asText() shouldNotBe "paid" }
    }

    @Test
    fun `one account's list shows that account only, and an unknown account is empty`() {
        val who = person()
        val other = person()
        buy(who)
        val others = buy(other)
        ids(get("admin/accounts/${who.sub}/plan-purchases", staff())) shouldNotContain others.id
        get("admin/accounts/${someone()}/plan-purchases", staff()).body!!["items"].size() shouldBe 0
    }

    @Test
    fun `pages follow the cursor, and a limit above 100 or a cursor not ours is refused`() {
        val who = person()
        val bought =
            (1..3L).map { day ->
                clock.now = PURCHASE_DAY.plus(Duration.ofDays(day))
                buy(who).id
            }
        val first = get("admin/accounts/${who.sub}/plan-purchases?limit=2", staff())
        ids(first) shouldBe bought.reversed().take(2)
        val cursor = first.body!!["nextCursor"].asText()
        val second = get("admin/accounts/${who.sub}/plan-purchases?limit=2&cursor=$cursor", staff())
        ids(second) shouldBe listOf(bought.first())
        second.body!!["nextCursor"].isNull shouldBe true
        get("admin/accounts/${who.sub}/plan-purchases?limit=101", staff()).status shouldBe 400
        get("admin/accounts/${who.sub}/plan-purchases?limit=0", staff()).status shouldBe 400
        get("admin/plan-refunds?limit=101", staff()).status shouldBe 400
        get("admin/plan-refunds?cursor=not-ours", staff()).status shouldBe 400
    }

    @Test
    fun `only staff with the permission read the lists, each read leaves a decision record`() {
        val who = person()
        buy(who)
        val lists = listOf("admin/accounts/${who.sub}/plan-purchases", "admin/plan-refunds")
        val client = "taxfiller-filing-service"
        val filing = Member(client, "", tokens.service(client, setOf(Scopes.PLAN_PERFORMANCE_WRITE), "billing-service"))
        for (path in lists) {
            get(path, who).status shouldBe 403
            get(path, staff(Role.SUPPORT)).status shouldBe 403
            get(path, staff(Role.ANALYST)).status shouldBe 403
            get(path, filing).status shouldBe 403
        }
        val admin = staff()
        lists.forEach { get(it, admin).status shouldBe 200 }
        val records = outboxWhere("audit.decision.v1", "permission", "plans.refunds").filter { it["subject"].asText() == admin.sub }
        records.map { it["result"].asText() } shouldBe listOf("allow", "allow")
    }

    @Test
    fun `with no account bound the refund policy shows waiting refunds only, and never writes`() {
        val who = person()
        val active = buy(who)
        val owed = buy(who)
        withdraw(who, owed.id).status shouldBe 200
        val seen =
            inFirm(null) {
                jdbc
                    .sql("select set_config('app.refund_queue', 'on', true)")
                    .query(String::class.java)
                    .single()
                val visible =
                    jdbc
                        .sql("select id::text from plan_purchase where holder_id = ?::uuid order by id")
                        .param(who.sub)
                        .query(String::class.java)
                        .list()
                val changed =
                    jdbc
                        .sql("update plan_purchase set refund_reference = 'X1' where holder_id = ?::uuid")
                        .param(who.sub)
                        .update()
                visible to changed
            }
        seen shouldBe (listOf(owed.id) to 0)
        inFirm(null) {
            jdbc
                .sql("select count(*) from plan_purchase where holder_id = ?::uuid")
                .param(who.sub)
                .query(Int::class.java)
                .single()
        } shouldBe 0
        active.status shouldBe 201
    }
}
