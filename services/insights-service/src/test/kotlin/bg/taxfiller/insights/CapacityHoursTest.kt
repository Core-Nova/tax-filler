package bg.taxfiller.insights

import bg.taxfiller.common.WeekCapacity
import bg.taxfiller.messaging.CapacityChanged
import bg.taxfiller.messaging.WorkEvents
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.math.BigDecimal
import java.time.Instant
import java.util.UUID

/** AF36: the weekly hours work-service announces set each member's capacity in the planner and the workload report. */
class CapacityHoursTest : InsightsTestBase() {
    private val monday get() = WeekCapacity.mondayOf(today)

    private fun set(
        firm: String,
        member: String?,
        hours: String?,
        at: Instant = Instant.now(),
    ) = deliver(
        WorkEvents.CAPACITY_CHANGED,
        CapacityChanged(UUID.randomUUID(), at, UUID.fromString(firm), null, member, hours?.let(::BigDecimal)),
    )

    private fun capacity(
        who: Member,
        member: String,
    ) = read("planner?week=$monday&member=$member", who).body!!["capacity"][0]["capacityHours"].asText()

    @Test
    fun `a member's own hours, then the firm's default, then the configured 40 hours set the capacity of a week`() {
        val firm = newFirm()
        val partner = partner(firm)
        val me = someone()
        val other = someone()
        capacity(partner, me) shouldBe "40.00"
        set(firm, null, "30")
        capacity(partner, other) shouldBe "30.00"
        set(firm, me, "22.5")
        capacity(partner, me) shouldBe "22.50"
        capacity(partner, other) shouldBe "30.00"
        set(firm, me, null)
        capacity(partner, me) shouldBe "30.00"
    }

    @Test
    fun `an older or repeated event changes nothing, and a removal is not undone by a late set`() {
        val firm = newFirm()
        val partner = partner(firm)
        val me = someone()
        val first = Instant.now().minusSeconds(60)
        set(firm, me, "20", first)
        set(firm, me, "20", first)
        capacity(partner, me) shouldBe "20.00"
        set(firm, me, null, first.plusSeconds(30))
        set(firm, me, "10", first.plusSeconds(10))
        capacity(partner, me) shouldBe "40.00"
    }

    @Test
    fun `the workload report and another firm follow the same hours`() {
        val firm = newFirm()
        val partner = partner(firm)
        val me = accountant(firm)
        planned(firm, PlanSpec(someone(), someone(), me.sub, monday.plusDays(2), "5"))
        set(firm, me.sub, "25")
        val period = "?from=$monday&to=${monday.plusDays(6)}"
        read("reports/workload$period", partner).body!!["rows"][0]["capacityHours"].asText() shouldBe "25.00"
        val stranger = partner(newFirm())
        capacity(stranger, me.sub) shouldBe "40.00"
    }
}
