package bg.taxfiller.billing

import bg.taxfiller.billing.model.SlotStore
import bg.taxfiller.billing.service.FirmTransactions
import bg.taxfiller.billing.service.SlotCounter
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import java.util.UUID

/** The cached counter on the real tables: one read per time to live, a new read after the time or an invalidation. */
class SlotCounterTest : BillingTestBase() {
    @Autowired lateinit var store: SlotStore

    @Autowired lateinit var transactions: FirmTransactions

    private class Ticking(
        var now: Instant,
    ) : Clock() {
        override fun getZone(): ZoneId = ZoneOffset.UTC

        override fun withZone(zone: ZoneId?): Clock = this

        override fun instant(): Instant = now
    }

    @Test
    fun `the counter keeps its numbers until the time passes or it is told of a change`() {
        val clock = Ticking(Instant.parse("2026-12-17T10:00:00Z"))
        val counter = SlotCounter(store, transactions, clock, Duration.ofSeconds(30))
        val ws = UUID.randomUUID()
        counter.totals(ws, 2026).limit shouldBe 0
        transactions.inFirm(ws) { store.setLimit(ws, 2026, 7, "staff-test", clock.now) }
        counter.totals(ws, 2026).limit shouldBe 0
        clock.now = clock.now.plusSeconds(31)
        counter.totals(ws, 2026).limit shouldBe 7
        transactions.inFirm(ws) { store.setLimit(ws, 2026, 8, "staff-test", clock.now) }
        counter.totals(ws, 2026).limit shouldBe 7
        counter.invalidate(ws, 2026)
        counter.totals(ws, 2026).limit shouldBe 8
        counter.read(ws, 2026).limit shouldBe 8
    }
}
