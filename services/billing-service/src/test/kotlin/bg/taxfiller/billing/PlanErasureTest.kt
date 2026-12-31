package bg.taxfiller.billing

import bg.taxfiller.billing.event.AccountEventsListener
import bg.taxfiller.billing.event.PlanEventSubjects
import bg.taxfiller.messaging.ErasureEvents
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.UserDeleted
import bg.taxfiller.security.Role
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import java.time.Duration
import java.util.UUID

/**
 * V42: `user.deleted` in billing-service: a running contract is ended so its refund is owed, only what paying it needs is
 * kept, and identity-service is told the erasure is complete once nothing is owed. Made-up plans, random ids.
 */
@SpringBootTest(
    properties = [
        CONSUMERS_OFF, RELAY_OFF, SWEEP_OFF, WITHDRAWAL_ONLY, TEST_PLAN_PRICE, TEST_PLAN_TERM, TEST_PLAN_CURRENCY, TEST_PLAN_TERMS,
        TEST_PLAN_TEXTS, TEST_TRADER,
    ],
)
@AutoConfigureMockMvc
@Import(TestBeans::class, MovableClockBeans::class)
class PlanErasureTest : BillingTestBase() {
    @Autowired lateinit var clock: MovableClock

    @Autowired lateinit var accounts: AccountEventsListener

    @BeforeEach
    fun reset() {
        clock.now = PURCHASE_DAY
    }

    private fun person(): Member {
        val sub = someone()
        return Member(sub, "", tokens.user(sub))
    }

    private fun buy(who: Member): Answer = create("plan-purchases", who, mapOf("planKey" to "test-plan"))

    private fun deleted(who: Member) {
        val event = UserDeleted(UUID.randomUUID(), FIXED_INSTANT, UUID.fromString(who.sub))
        accounts.onDeleted(Event(ErasureEvents.USER_DELETED, json.writeValueAsBytes(event), event.eventId.toString(), 1))
    }

    private fun confirmations(who: Member): Int = outboxWhere(ErasureEvents.ERASURE_COMPLETED, "userId", who.sub).size

    private fun <T : Any> one(
        who: Member,
        sql: String,
        type: Class<T>,
    ): T? =
        inFirm(who.sub) {
            jdbc
                .sql(sql)
                .query(type)
                .optional()
                .orElse(null)
        }

    private fun count(
        who: Member,
        table: String,
    ): Int = one(who, "select count(*) from $table", Int::class.javaObjectType)!!

    private fun recordPaid(
        who: Member,
        id: String,
    ): Answer {
        val staff = someone()
        val admin = Member(staff, "", tokens.user(staff, setOf(Role.ADMIN)))
        return post("admin/accounts/${who.sub}/plan-purchases/$id/refund-payment", admin, mapOf("reference" to "TRF-1"))
    }

    @Test
    fun `deleting the account ends a running plan and keeps the refund owed until it is paid`() {
        val who = person()
        val bought = buy(who)
        // served from 4 January; 30 days later 270 of 300 days are unused
        clock.now =
            bought.body!!["serviceStartsAt"]
                .asText()
                .let { java.time.Instant.parse(it) }
                .plus(Duration.ofDays(30))
        deleted(who)
        one(who, "select status || ' ' || refund_amount || ' ' || refund_status from plan_purchase", String::class.java) shouldBe
            "ended 27.00 owed"
        one(who, "select purchased_by || ' ' || ended_by from plan_purchase", String::class.java) shouldBe "erased erased"
        count(who, "plan_confirmation") shouldBe 0
        confirmations(who) shouldBe 0
        outboxWhere(PlanEventSubjects.ENDED, "purchaseId", bought.id).size shouldBe 0
        val staff = someone()
        val list = get("admin/accounts/${who.sub}/plan-purchases", Member(staff, "", tokens.user(staff, setOf(Role.ADMIN))))
        list.body!!["items"].map { it["refundStatus"].asText() } shouldContain "owed"

        recordPaid(who, bought.id).status shouldBe 200
        confirmations(who) shouldBe 1
        recordPaid(who, bought.id).status shouldBe 200
        deleted(who)
        confirmations(who) shouldBe 1
        count(who, "plan_purchase") shouldBe 1
    }

    @Test
    fun `the name of a withdrawal stays only while it says whom to pay by hand`() {
        val who = person()
        val bought = buy(who)
        post("plan-purchases/${bought.id}/withdrawal", who, WITHDRAWAL_STATEMENT).status shouldBe 200
        deleted(who)
        val name = "select withdrawal_consumer_name from plan_purchase"
        one(who, name, String::class.java) shouldBe "Проба Примерна"
        recordPaid(who, bought.id).status shouldBe 200
        one(who, name, String::class.java) shouldBe null
        confirmations(who) shouldBe 1
    }

    @Test
    fun `a purchase that moved no money is deleted, other accounts keep theirs, and a repeat changes nothing`() {
        val who = person()
        val other = person()
        val mine = buy(who)
        buy(other)
        clock.now = PURCHASE_DAY.plus(Duration.ofDays(400))
        deleted(who)
        count(who, "plan_purchase") shouldBe 0
        count(who, "plan_confirmation") shouldBe 0
        count(other, "plan_purchase") shouldBe 1
        count(other, "plan_confirmation") shouldBe 1
        confirmations(who) shouldBe 1
        deleted(who)
        confirmations(who) shouldBe 1
        get("plan-purchases/${mine.id}/confirmation", who).status shouldBe 404
        // the last access token still lives for minutes: it buys nothing more
        buy(who).status shouldBe 404
    }

    @Test
    fun `an account without plans is confirmed at once, and a malformed event is dropped`() {
        val who = person()
        deleted(who)
        confirmations(who) shouldBe 1
        accounts.onDeleted(Event(ErasureEvents.USER_DELETED, "not json".toByteArray(), "x", 1))
    }
}
