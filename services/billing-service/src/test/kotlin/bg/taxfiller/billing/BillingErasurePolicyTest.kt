package bg.taxfiller.billing

import bg.taxfiller.billing.repository.OpenMoneyReader
import bg.taxfiller.billing.service.BillingErasurePolicy
import bg.taxfiller.records.erasure.ErasureScope
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZoneOffset
import java.util.UUID

/** V48 (ADR 0007): money that is moving and invoices that must stay. */
class BillingErasurePolicyTest {
    private var refund = false
    private var payment = false
    private var newest: LocalDate? = null
    private val money =
        object : OpenMoneyReader {
            override fun hasPendingRefund(
                firmId: UUID,
                clientId: UUID?,
            ) = refund

            override fun hasPendingPayment(
                firmId: UUID,
                clientId: UUID?,
            ) = payment

            override fun newestInvoice(
                firmId: UUID,
                clientId: UUID,
            ) = newest
        }
    private val ofClient = ErasureScope(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID())
    private val ofFirm = ofClient.copy(clientId = null)

    private fun reasons(
        scope: ErasureScope,
        now: String = "2036-12-31T10:00:00Z",
    ) = BillingErasurePolicy(money, 10, ZoneId.of("Europe/Sofia"), Clock.fixed(Instant.parse(now), ZoneOffset.UTC)).reasonsAgainst(scope)

    @Test
    fun `invoices keep a client group until ten years after the year of the newest, and never the firm`() {
        reasons(ofClient) shouldBe emptyList()
        newest = LocalDate.of(2026, 2, 1)
        reasons(ofClient) shouldBe listOf("retention_running")
        reasons(ofClient, "2036-12-31T23:00:00Z") shouldBe emptyList()
        reasons(ofFirm) shouldBe emptyList()
    }

    @Test
    fun `money that is moving keeps both`() {
        refund = true
        payment = true
        reasons(ofClient) shouldBe listOf("refund_owed", "payment_in_progress")
        reasons(ofFirm) shouldBe listOf("refund_owed", "payment_in_progress")
    }
}
