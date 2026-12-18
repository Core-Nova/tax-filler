package bg.taxfiller.work

import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

/** AF36: the firm's weekly hours and a member's own set the capacity of a week; every change is announced with ids and hours only. */
class CapacitySettingsTest : WorkTestBase() {
    private val week = "capacity?from=2026-12-07&to=2026-12-13"

    private fun hours(
        who: Member,
        member: Member,
    ) = get("$week&member=${member.sub}", who).body!!["rows"][0]["capacityHours"].asDouble()

    @Test
    fun `a member's own hours, the firm's default and the configured default apply in that order`() {
        val firm = newFirm()
        val partner = partner(firm)
        val own = accountant(firm)
        val other = accountant(firm)
        joined(own)
        joined(other)
        hours(partner, other) shouldBe 40.0

        put("capacity/settings/default", partner, null, mapOf("weeklyHours" to 37.5)).status shouldBe 204
        hours(partner, other) shouldBe 37.5
        put("capacity/settings/members/${own.sub}", partner, null, mapOf("weeklyHours" to 20)).status shouldBe 204
        hours(partner, own) shouldBe 20.0
        hours(partner, other) shouldBe 37.5

        val settings = get("capacity/settings", member(firm, "read-only")).body!!
        settings["defaultWeeklyHours"].asText() shouldBe "37.50"
        settings["firmDefaultSet"].asBoolean() shouldBe true
        settings["members"].map { it["memberId"].asText() to it["weeklyHours"].asText() } shouldBe listOf(own.sub to "20.00")

        put("capacity/settings/members/${own.sub}", partner, null, mapOf("weeklyHours" to null)).status shouldBe 204
        hours(partner, own) shouldBe 37.5
        get("capacity/settings", partner).body!!["members"].size() shouldBe 0
    }

    @Test
    fun `absences are taken off the member's own hours, a day being a fifth of their week`() {
        val firm = newFirm()
        val partner = partner(firm)
        val me = accountant(firm)
        val membership = joined(me)
        put("capacity/settings/members/${me.sub}", partner, null, mapOf("weeklyHours" to 20)).status shouldBe 204
        away(me, membership, java.time.LocalDate.parse("2026-12-08"), java.time.LocalDate.parse("2026-12-08"))
        val row = get("$week&member=${me.sub}", partner).body!!["rows"][0]
        row["absenceHours"].asDouble() shouldBe 4.0
        row["capacityHours"].asDouble() shouldBe 16.0
    }

    @Test
    fun `only a partner sets hours, only for an active member, and the hours must be 0 to 80 with two places`() {
        val firm = newFirm()
        val partner = partner(firm)
        val me = accountant(firm)
        joined(me)
        put("capacity/settings/default", me, null, mapOf("weeklyHours" to 30)).status shouldBe 403
        put("capacity/settings/default", partner, null, mapOf("weeklyHours" to 81)).status shouldBe 400
        put("capacity/settings/default", partner, null, mapOf("weeklyHours" to -1)).status shouldBe 400
        put("capacity/settings/default", partner, null, mapOf("weeklyHours" to "40.123")).status shouldBe 400
        put("capacity/settings/default", partner, null, mapOf("weeklyHours" to null)).status shouldBe 400
        put("capacity/settings/members/${someone()}", partner, null, mapOf("weeklyHours" to 10)).status shouldBe 404
        put("capacity/settings/members/${me.sub}", partner, null, mapOf("weeklyHours" to 0)).status shouldBe 204
        hours(partner, me) shouldBe 0.0
    }

    @Test
    fun `a change is announced with ids and hours, a removal with no hours, and another firm is not touched`() {
        val firm = newFirm()
        val partner = partner(firm)
        val me = accountant(firm)
        joined(me)
        put("capacity/settings/members/${me.sub}", partner, null, mapOf("weeklyHours" to 32.5)).status shouldBe 204
        put("capacity/settings/members/${me.sub}", partner, null, mapOf("weeklyHours" to null)).status shouldBe 204
        put("capacity/settings/default", partner, null, mapOf("weeklyHours" to 36)).status shouldBe 204
        val events = outboxWhere("work.capacity.changed.v1", "firmId", firm)
        events.size shouldBe 3
        events[0]["memberId"].asText() shouldBe me.sub
        events[0]["weeklyHours"].asDouble() shouldBe 32.5
        events[1]["weeklyHours"]?.isNull ?: true shouldBe true
        events[2]["memberId"]?.isNull ?: true shouldBe true
        events[2]["weeklyHours"].asDouble() shouldBe 36.0

        val stranger = partner(newFirm())
        get("capacity/settings", stranger).body!!["defaultWeeklyHours"].asText() shouldBe "40.00"
        get("capacity/settings", stranger).body!!["firmDefaultSet"].asBoolean() shouldBe false
    }
}
