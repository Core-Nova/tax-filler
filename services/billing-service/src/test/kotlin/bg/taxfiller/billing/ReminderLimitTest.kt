package bg.taxfiller.billing

import bg.taxfiller.messaging.NotifyContract
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import java.time.Duration
import java.time.LocalDate
import java.time.ZoneId
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors

/**
 * AX10: the limit on payment reminders of one invoice (one a day, five in 30 days by default): the refusal carries when
 * the next one is allowed, the interval and the cap run on a moved clock, two at once send one, and other invoices and
 * firms are not touched.
 */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, SWEEP_OFF, WEBHOOK_SECRET_ON, BILLING_ON])
@AutoConfigureMockMvc
@Import(TestBeans::class, MovableClockBeans::class)
class ReminderLimitTest : BillingTestBase() {
    @Autowired lateinit var clock: MovableClock

    @BeforeEach
    fun resetClock() {
        clock.now = PURCHASE_DAY
    }

    private fun remind(
        who: Member,
        invoiceId: String,
    ): Answer = post("invoices/$invoiceId/remind", who, emptyMap<String, Any>())

    private fun notices(invoiceId: String): Int =
        outboxWhere(NotifyContract.REQUESTED, "eventKey", "billing.invoice.reminder").count {
            it["refs"]["invoiceId"].asText() == invoiceId
        }

    private fun issuedWithContact(): Triple<Member, Answer, Member> {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        val contact = contact(firm, client)
        val today = LocalDate.ofInstant(clock.now, ZoneId.of("Europe/Sofia"))
        return Triple(partner, issueWith(newInvoice(partner, client), partner, issueInput(today)).also { it.status shouldBe 200 }, contact)
    }

    @Test
    fun `a second reminder inside the interval is refused with the time the next is allowed, and goes through after it`() {
        val (partner, invoice, _) = issuedWithContact()
        remind(partner, invoice.id).status shouldBe 202
        clock.now = clock.now.plus(Duration.ofHours(5))
        val refused = remind(partner, invoice.id)
        refused.status shouldBe 429
        refused.code shouldBe "reminder_rate_limited"
        refused.body!!["nextAllowedAt"].asText() shouldBe PURCHASE_DAY.plus(Duration.ofHours(24)).toString()
        refused.body!!["retryAfterSeconds"].asLong() shouldBe Duration.ofHours(19).seconds + 1
        refused.body!!["reason"].asText() shouldBe "interval"
        notices(invoice.id) shouldBe 1
        get("invoices/${invoice.id}/history", partner).body!!["items"].count { it["note"]?.asText() == "reminder" } shouldBe 1
        clock.now = PURCHASE_DAY.plus(Duration.ofHours(24))
        remind(partner, invoice.id).status shouldBe 202
        notices(invoice.id) shouldBe 2
    }

    @Test
    fun `at most five reminders in 30 days, then the refusal names when the oldest leaves the period`() {
        val (partner, invoice, _) = issuedWithContact()
        repeat(5) {
            remind(partner, invoice.id).status shouldBe 202
            clock.now = clock.now.plus(Duration.ofHours(25))
        }
        // 125 hours on: the interval has passed but the cap has not
        val refused = remind(partner, invoice.id)
        refused.status shouldBe 429
        refused.body!!["reason"].asText() shouldBe "cap"
        refused.body!!["nextAllowedAt"].asText() shouldBe PURCHASE_DAY.plus(Duration.ofDays(30)).toString()
        notices(invoice.id) shouldBe 5
        clock.now = PURCHASE_DAY.plus(Duration.ofDays(30))
        remind(partner, invoice.id).status shouldBe 202
        notices(invoice.id) shouldBe 6
    }

    @Test
    fun `two reminders at the same moment send one notice`() {
        val (partner, invoice, _) = issuedWithContact()
        val pool = Executors.newFixedThreadPool(2)
        val start = CountDownLatch(1)
        val answers =
            try {
                val calls = List(2) { pool.submit<Answer> { start.await().let { remind(partner, invoice.id) } } }
                start.countDown()
                calls.map { it.get() }
            } finally {
                pool.shutdown()
            }
        answers.map { it.status }.sorted() shouldBe listOf(202, 429)
        notices(invoice.id) shouldBe 1
    }

    @Test
    fun `the limit is per invoice and another firm's invoice is still not found`() {
        val (partner, invoice, _) = issuedWithContact()
        val (_, other, _) = issuedWithContact()
        remind(partner, invoice.id).status shouldBe 202
        remind(partner, invoice.id).status shouldBe 429
        remind(partner, other.id).status shouldBe 404
        val (otherPartner, second, _) = issuedWithContact()
        remind(otherPartner, second.id).status shouldBe 202
    }

    @Test
    fun `a refused reminder on an invoice that cannot be reminded of keeps the rule it has`() {
        val firm = newFirm()
        val partner = partner(firm)
        val draft = newInvoice(partner)
        remind(partner, draft.id).code shouldBe "transition_not_allowed"
        remind(partner, draft.id).code shouldBe "transition_not_allowed"
    }
}
