package bg.taxfiller.work

import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.boot.test.context.SpringBootTest

/** AF17: what the firm sets: the rules (partner), each member's hours (their own, or anyone's for a partner), isolation between firms. */
class BookingAdminTest : BookingTestBase() {
    @Test
    fun `the rules start at the defaults, a partner sets them, others read them`() {
        val firm = newFirm()
        val boss = partner(firm)
        val staff = accountant(firm)
        val before = get("booking/settings", staff).body!!
        before["custom"].asBoolean() shouldBe false
        before["settings"]["slotMinutes"].asInt() shouldBe 30
        before["settings"]["horizonWeeks"].asInt() shouldBe 4
        before["settings"]["noticeHours"].asInt() shouldBe 24
        before["settings"]["cancelHours"].asInt() shouldBe 24
        staff.setRules(slot = 45).status shouldBe 403
        boss.setRules(slot = 45, buffer = 10, horizon = 6, notice = 12, cancel = 48).status shouldBe 204
        val after = get("booking/settings", staff).body!!
        after["custom"].asBoolean() shouldBe true
        after["settings"]["slotMinutes"].asInt() shouldBe 45
        after["settings"]["bufferMinutes"].asInt() shouldBe 10
        after["settings"]["horizonWeeks"].asInt() shouldBe 6
        after["settings"]["cancelHours"].asInt() shouldBe 48
        boss.setRules(slot = 5).status shouldBe 400
        boss.setRules(horizon = 13).status shouldBe 400
        boss.setRules(cancel = 200).status shouldBe 400
        put("booking/settings", boss, null, mapOf("slotMinutes" to 30)).status shouldBe 400
        get("booking/settings", partner(newFirm())).body!!["custom"].asBoolean() shouldBe false
    }

    @Test
    fun `a member sets their own hours, a partner anyone's, and only an active member has hours`() {
        val firm = newFirm()
        val boss = partner(firm)
        val me = accountant(firm).also { joined(it) }
        val colleague = accountant(firm).also { joined(it) }
        val outsider = accountant(firm)
        setHours(me).status shouldBe 204
        setHours(colleague, by = me).status shouldBe 403
        setHours(colleague, listOf(mapOf("weekday" to 2, "startMinute" to 600, "endMinute" to 900)), by = boss).status shouldBe 204
        setHours(outsider, by = boss).status shouldBe 404

        val hours = get("booking/settings", boss).body!!["members"]
        hours.map { it["memberId"].asText() }.toSet() shouldBe setOf(me.sub, colleague.sub)
        hours.first { it["memberId"].asText() == colleague.sub }["intervals"].size() shouldBe 1
        hours.first { it["memberId"].asText() == me.sub }["intervals"].size() shouldBe 7

        setHours(me, emptyList()).status shouldBe 204
        get("booking/settings", boss).body!!["members"].map { it["memberId"].asText() } shouldBe listOf(colleague.sub)
        get("booking/settings", partner(newFirm())).body!!["members"].size() shouldBe 0
    }

    @Test
    fun `hours that overlap, run backwards or leave the week are refused`() {
        val firm = newFirm()
        val me = accountant(firm).also { joined(it) }
        setHours(me, listOf(day(540, 720), day(700, 900))).body!!["errors"][0]["code"].asText() shouldBe "overlap"
        setHours(me, listOf(day(600, 600))).body!!["errors"][0]["code"].asText() shouldBe "before_start"
        setHours(me, listOf(day(540, 720, weekday = 8))).status shouldBe 400
        setHours(me, listOf(day(540, 1500))).status shouldBe 400
        setHours(me, (0..4).map { day(60 * it, 60 * it + 30) }).body!!["errors"][0]["code"].asText() shouldBe "too_many"
        put("booking/hours/${me.sub}", me, null, mapOf("nothing" to 1)).status shouldBe 204
        setHours(me, listOf(day(540, 720), day(780, 1020))).status shouldBe 204
    }
}

private fun day(
    start: Int,
    end: Int,
    weekday: Int = 1,
) = mapOf("weekday" to weekday, "startMinute" to start, "endMinute" to end)

/** `firm.booking` at its registry default (off, `firm.work` and `firm.calendar` on), so every booking route answers 404. */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, CALENDAR_ON, SWEEP_OFF, CALENDAR_KEYS])
class BookingFlagOffTest : WorkTestBase() {
    @Test
    fun `the firm routes and the portal routes are 404 while the flag is off`() {
        val firm = newFirm()
        val boss = partner(firm)
        val client = someone()
        val contact = contact(firm, client, listOf("upload"))
        get("booking/settings", boss).status shouldBe 404
        put("booking/settings", boss, null, mapOf("slotMinutes" to 30)).status shouldBe 404
        put("booking/hours/${boss.sub}", boss, null, mapOf("intervals" to emptyList<Any>())).status shouldBe 404
        get("portal/booking/slots?clientId=$client", contact).status shouldBe 404
        get("portal/booking/meetings", contact).status shouldBe 404
        post(
            "portal/booking/meetings",
            contact,
            mapOf("clientId" to client, "memberId" to boss.sub, "start" to "2030-01-01T08:00:00Z"),
        ).status shouldBe
            404
        post("portal/booking/meetings/${someone()}/cancel", contact, emptyMap<String, String>()).status shouldBe 404
    }
}

/** `firm.booking` on without `firm.calendar`: a booking would be a meeting of a calendar that is off, so the routes stay 404. */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, "taxfiller.work.flags.enabled=firm.work,firm.booking", SWEEP_OFF, CALENDAR_KEYS])
class BookingNeedsCalendarTest : WorkTestBase() {
    @Test
    fun `booking alone does nothing`() {
        get("booking/settings", partner(newFirm())).status shouldBe 404
    }
}
