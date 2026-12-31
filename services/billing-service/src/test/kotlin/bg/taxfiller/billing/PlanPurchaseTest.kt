package bg.taxfiller.billing

import bg.taxfiller.billing.event.PlanEventSubjects
import com.fasterxml.jackson.databind.JsonNode
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe
import io.kotest.matchers.shouldNotBe
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Import
import org.springframework.context.annotation.Primary
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset

/** Only `billing.withdrawal` on (not `firm.billing`): a person's plans sit outside the firm module's gate. */
const val WITHDRAWAL_ONLY = "taxfiller.billing.flags.enabled=billing.withdrawal"

/** The withdrawal statement as the app sends it: the version of its text and a made-up name. */
val WITHDRAWAL_STATEMENT = mapOf("statementVersion" to "2027-01", "consumerName" to "Проба Примерна")

/** A made-up plan for the tests: 30.00 EUR for a term of 300 days, under terms version 2026-12. */
const val TEST_PLAN_PRICE = "taxfiller.billing.plans.catalogue.test-plan.price=30.00"
const val TEST_PLAN_TERM = "taxfiller.billing.plans.catalogue.test-plan.term-days=300"
const val TEST_PLAN_CURRENCY = "taxfiller.billing.plans.catalogue.test-plan.currency=EUR"
const val TEST_PLAN_TERMS = "taxfiller.billing.plans.catalogue.test-plan.terms-version=2026-12"

/** A clock the tests move; it starts on a fixed day so the period's end is known. */
class MovableClock(
    var now: Instant,
) : Clock() {
    override fun getZone(): ZoneId = ZoneOffset.UTC

    override fun withZone(zone: ZoneId?): Clock = this

    override fun instant(): Instant = now
}

@TestConfiguration
class MovableClockBeans {
    @Bean
    @Primary
    fun movableClock(): MovableClock = MovableClock(PURCHASE_DAY)
}

/** 12:00 in Sofia on 20 December 2026: the withdrawal period ends at 2027-01-04T00:00 Sofia (2027-01-03T22:00Z). */
internal val PURCHASE_DAY: Instant = Instant.parse("2026-12-20T10:00:00Z")

/**
 * V14: buying a paid plan with and without the early start, and withdrawing from it online: the recorded versions
 * and times, the refunds, the period, repeats, other accounts, in-person only and the events (ids, never an amount).
 */
@SpringBootTest(
    properties = [
        CONSUMERS_OFF, RELAY_OFF, SWEEP_OFF, WITHDRAWAL_ONLY, TEST_PLAN_PRICE, TEST_PLAN_TERM, TEST_PLAN_CURRENCY, TEST_PLAN_TERMS,
        TEST_PLAN_TEXTS, TEST_TRADER,
    ],
)
@AutoConfigureMockMvc
@Import(TestBeans::class, MovableClockBeans::class)
class PlanPurchaseTest : BillingTestBase() {
    @Autowired lateinit var clock: MovableClock

    @BeforeEach
    fun resetClock() {
        clock.now = PURCHASE_DAY
    }

    private fun person(): Member {
        val sub = someone()
        return Member(sub, "", tokens.user(sub))
    }

    private val early =
        mapOf(
            "planKey" to "test-plan",
            "expressRequest" to mapOf("textVersion" to "2026-12"),
            "withdrawalAcknowledgement" to mapOf("textVersion" to "2026-12"),
        )

    private fun buy(
        who: Member,
        body: Map<String, Any> = mapOf("planKey" to "test-plan"),
        key: String = someone(),
    ): Answer = create("plan-purchases", who, body, key)

    private fun withdraw(
        who: Member,
        id: String,
        statement: Map<String, String> = WITHDRAWAL_STATEMENT,
    ): Answer = post("plan-purchases/$id/withdrawal", who, statement)

    private fun events(
        subject: String,
        purchaseId: String,
    ): List<JsonNode> = outboxWhere(subject, "purchaseId", purchaseId)

    @Test
    fun `a purchase without the early start starts the service when the period ends and is announced`() {
        val who = person()
        val bought = buy(who)
        bought.status shouldBe 201
        val body = bought.body!!
        body["price"]["amount"].asText() shouldBe "30.00"
        body["price"]["currency"].asText() shouldBe "EUR"
        body["status"].asText() shouldBe "active"
        body["concludedAt"].asText() shouldBe "2026-12-20T10:00:00Z"
        body["withdrawalEndsAt"].asText() shouldBe "2027-01-03T22:00:00Z"
        body["serviceStartsAt"].asText() shouldBe "2027-01-03T22:00:00Z"
        body["canWithdraw"].asBoolean() shouldBe true
        body.has("earlyStart") shouldBe false

        val event = events(PlanEventSubjects.PURCHASED, bought.id).single()
        event["accountId"].asText() shouldBe who.sub
        event["actorId"].asText() shouldBe who.sub
        event["earlyStart"].asBoolean() shouldBe false
        event.has("price") shouldBe false
        event.has("earlyStartRequestVersion") shouldBe false
    }

    @Test
    fun `the express request and the acknowledgement are recorded with their versions and times`() {
        val who = person()
        val bought = buy(who, early)
        bought.status shouldBe 201
        val start = bought.body!!["earlyStart"]
        start["requestVersion"].asText() shouldBe "2026-12"
        start["acknowledgementVersion"].asText() shouldBe "2026-12"
        start["requestedAt"].asText() shouldBe "2026-12-20T10:00:00Z"
        start["acknowledgedAt"].asText() shouldBe "2026-12-20T10:00:00Z"
        bought.body!!["serviceStartsAt"].asText() shouldBe "2026-12-20T10:00:00Z"

        val event = events(PlanEventSubjects.PURCHASED, bought.id).single()
        event["earlyStart"].asBoolean() shouldBe true
        event["earlyStartRequestVersion"].asText() shouldBe "2026-12"
        event["acknowledgementVersion"].asText() shouldBe "2026-12"
    }

    @Test
    fun `the request and the acknowledgement go together, with known versions, for a known plan`() {
        val who = person()
        val onlyRequest = mapOf("planKey" to "test-plan", "expressRequest" to mapOf("textVersion" to "2026-12"))
        buy(who, onlyRequest).let {
            it.status shouldBe 400
            it.body!!["errors"][0]["field"].asText() shouldBe "withdrawalAcknowledgement"
        }
        val onlyAck = mapOf("planKey" to "test-plan", "withdrawalAcknowledgement" to mapOf("textVersion" to "2026-12"))
        buy(who, onlyAck).body!!["errors"][0]["field"].asText() shouldBe "expressRequest"
        val oldText = early + ("expressRequest" to mapOf("textVersion" to "2020-01"))
        buy(who, oldText).let {
            it.status shouldBe 400
            it.body!!["errors"][0]["code"].asText() shouldBe "unknown_version"
        }
        buy(who, mapOf("planKey" to "no-such-plan")).body!!["errors"][0]["code"].asText() shouldBe "unknown_plan"
        get("plan-purchases", who).body!!["items"].toList().shouldBeEmpty()
    }

    @Test
    fun `the same idempotency key answers the first purchase`() {
        val who = person()
        val key = someone()
        val first = buy(who, key = key)
        val again = buy(who, early, key)
        again.status shouldBe 201
        again.id shouldBe first.id
        again.body!!.has("earlyStart") shouldBe false
        get("plan-purchases", who).body!!["items"].toList() shouldHaveSize 1
    }

    @Test
    fun `a withdrawal without the early start refunds the whole price and is taken once`() {
        val who = person()
        val bought = buy(who)
        clock.now = PURCHASE_DAY.plus(Duration.ofDays(3))
        val withdrawn = withdraw(who, bought.id)
        withdrawn.status shouldBe 200
        val body = withdrawn.body!!
        body["status"].asText() shouldBe "withdrawn"
        body["canWithdraw"].asBoolean() shouldBe false
        body["withdrawal"]["statementVersion"].asText() shouldBe "2027-01"
        body["withdrawal"]["receivedAt"].asText() shouldBe "2026-12-23T10:00:00Z"
        body["withdrawal"]["refund"]["amount"].asText() shouldBe "30.00"

        clock.now = PURCHASE_DAY.plus(Duration.ofDays(4))
        val again = withdraw(who, bought.id)
        again.status shouldBe 200
        again.body!!["withdrawal"]["receivedAt"].asText() shouldBe "2026-12-23T10:00:00Z"

        val event = events(PlanEventSubjects.WITHDRAWN, bought.id).single()
        event["statementVersion"].asText() shouldBe "2027-01"
        event["receivedAt"].asText() shouldBe "2026-12-23T10:00:00Z"
        event["refundDue"].asBoolean() shouldBe true
        event.has("refund") shouldBe false
        // what the receipt repeats (ЗЗП чл. 52а, ал. 5): whose statement, which contract
        event["consumerName"].asText() shouldBe "Проба Примерна"
        event["planKey"].asText() shouldBe "test-plan"
        event["concludedAt"].asText() shouldBe "2026-12-20T10:00:00Z"
        inFirm(who.sub) {
            jdbc.sql("select withdrawal_consumer_name from plan_purchase").query(String::class.java).single()
        } shouldBe "Проба Примерна"
    }

    @Test
    fun `a withdrawal after an early start refunds the price less the part of the term served`() {
        val who = person()
        val bought = buy(who, early)
        clock.now = PURCHASE_DAY.plus(Duration.ofDays(3))
        withdraw(who, bought.id).body!!["withdrawal"]["refund"]["amount"].asText() shouldBe "29.70"
    }

    @Test
    fun `the withdrawal function closes when the period ends`() {
        val who = person()
        val inTime = buy(who)
        val late = buy(who)
        clock.now = Instant.parse("2027-01-03T21:59:59Z")
        withdraw(who, inTime.id).status shouldBe 200
        clock.now = Instant.parse("2027-01-03T22:00:00Z")
        withdraw(who, late.id).let {
            it.status shouldBe 409
            it.code shouldBe "withdrawal_period_over"
        }
        val items = get("plan-purchases", who).body!!["items"].associateBy { it["id"].asText() }
        items.getValue(late.id)["canWithdraw"].asBoolean() shouldBe false
        items.getValue(late.id)["status"].asText() shouldBe "active"
        events(PlanEventSubjects.WITHDRAWN, late.id).shouldBeEmpty()
    }

    @Test
    fun `withdrawal statement versions are checked, and the text without the name is no longer taken`() {
        val who = person()
        val bought = buy(who)
        listOf("1999-01", "2026-12").forEach { version ->
            withdraw(who, bought.id, mapOf("statementVersion" to version)).let {
                it.status shouldBe 400
                it.body!!["errors"][0]["code"].asText() shouldBe "unknown_version"
            }
        }
        get("plan-purchases", who).body!!["items"][0]["status"].asText() shouldBe "active"
    }

    @Test
    fun `a statement names the person, in letters the receipt can print`() {
        val who = person()
        val bought = buy(who)
        val refused =
            mapOf(
                "" to "required",
                "   " to "required",
                "x@example.test" to "invalid",
                "Проба 100" to "invalid",
                "а".repeat(121) to "invalid",
            )
        refused.forEach { (name, code) ->
            withdraw(who, bought.id, WITHDRAWAL_STATEMENT + ("consumerName" to name)).let {
                it.status shouldBe 400
                it.body!!["errors"][0]["field"].asText() shouldBe "consumerName"
                it.body!!["errors"][0]["code"].asText() shouldBe code
            }
        }
        withdraw(who, bought.id, WITHDRAWAL_STATEMENT - "consumerName").body!!["errors"][0]["code"].asText() shouldBe "required"
        get("plan-purchases", who).body!!["items"][0]["status"].asText() shouldBe "active"

        withdraw(who, bought.id, WITHDRAWAL_STATEMENT + ("consumerName" to "  Anne-Marie   O'Sample Jr. ")).status shouldBe 200
        events(PlanEventSubjects.WITHDRAWN, bought.id).single()["consumerName"].asText() shouldBe "Anne-Marie O'Sample Jr."
    }

    @Test
    fun `another account neither sees nor withdraws a purchase`() {
        val owner = person()
        val bought = buy(owner)
        val other = person()
        withdraw(other, bought.id).status shouldBe 404
        get("plan-purchases", other).body!!["items"].toList().shouldBeEmpty()
        inFirm(other.sub) { jdbc.sql("select count(*) from plan_purchase").query(Int::class.java).single() } shouldBe 0
        inFirm(owner.sub) { jdbc.sql("select count(*) from plan_purchase").query(Int::class.java).single() } shouldBe 1
        get("plan-purchases", owner).body!!["items"][0]["status"].asText() shouldBe "active"
    }

    @Test
    fun `an accountant acting for the person can neither buy nor withdraw (in person only)`() {
        val owner = person()
        val bought = buy(owner)
        val delegated = Member(owner.sub, "", tokens.delegated(owner.sub, someone(), setOf("case:read", "case:write"), setOf(2026)))
        buy(delegated).status shouldBe 403
        withdraw(delegated, bought.id).status shouldBe 403
        get("plan-purchases", delegated).status shouldBe 403
        val list = get("plan-purchases", owner).body!!["items"]
        list.toList() shouldHaveSize 1
        list[0]["status"].asText() shouldNotBe "withdrawn"
    }
}
