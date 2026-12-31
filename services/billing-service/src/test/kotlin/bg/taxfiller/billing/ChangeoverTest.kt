package bg.taxfiller.billing

import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.context.annotation.Import
import java.time.Instant
import java.time.LocalDate

/**
 * V50, on a moved clock: the currency of a document is the one of the day it is issued. The finding's case: a December
 * 2025 fee of 200 and 40 leva issued on 5 January 2026 is 102.26 and 20.45 euro.
 */
@Import(TestBeans::class, MovableClockBeans::class)
class ChangeoverTest : BillingTestBase() {
    @Autowired lateinit var clock: MovableClock

    private val december = Instant.parse("2025-12-29T10:00:00Z")
    private val january = Instant.parse("2026-01-05T10:00:00Z")

    private fun december(who: Member): Answer {
        val lines = listOf(mapOf("description" to "Example service", "unitPrice" to "200.00"))
        return create("invoices", who, mapOf("clientId" to someone(), "period" to "2025-12", "lines" to lines)).also {
            it.status shouldBe
                201
        }
    }

    @Test
    fun `a draft of December issued in January is in euro, one issued in December stays in leva and is credited in euro`() {
        val partner = partner(newFirm())
        clock.now = december
        val open = december(partner)
        open.body!!["data"]["currency"].asText() shouldBe "BGN"
        val old = issueWith(december(partner), partner, issueInput(LocalDate.of(2025, 12, 29)))
        old.body!!["data"]["total"]["currency"].asText() shouldBe "BGN"
        old.body["data"].has("original") shouldBe false

        clock.now = january
        issueWith(open, partner, mapOf("recipient" to CLIENT)).code shouldBe "tax_event_date_required"
        val issued = issueWith(open, partner, issueInput(LocalDate.of(2025, 12, 31))).body!!["data"]
        issued["net"]["amount"].asText() shouldBe "102.26"
        issued["vat"]["amount"].asText() shouldBe "20.45"
        issued["total"]["currency"].asText() shouldBe "EUR"
        issued["issueDate"].asText() shouldBe "2026-01-05"
        issued.has("warnings") shouldBe false

        val credited = move("invoices/${old.id}", partner, old.ifMatch(), "credited", mapOf("reason" to "Example"))
        val note = get("invoices/${credited.body!!["data"]["creditedBy"].asText()}", partner).body!!["data"]
        note["net"]["amount"].asText() shouldBe "-102.26"
        note["total"]["currency"].asText() shouldBe "EUR"
        note["original"]["total"].asText() shouldBe "-240.00"
        note["invoiceRef"]["issueDate"].asText() shouldBe "2025-12-29"
        val kept = get("invoices/${old.id}", partner).body!!["data"]
        kept["total"] shouldBe old.body["data"]["total"]
        kept["lines"] shouldBe old.body["data"]["lines"]
    }
}
