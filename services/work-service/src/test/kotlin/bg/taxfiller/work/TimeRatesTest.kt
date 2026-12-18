package bg.taxfiller.work

import com.fasterxml.jackson.databind.JsonNode
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

/** AF24: the firm's billable and cost rates, who sees them, and the value of time per client group. */
class TimeRatesTest : TimeTrackingTestBase() {
    private val week = "from=2020-01-01&to=2020-12-31"

    private fun entry(
        who: Member,
        job: String,
        minutes: Int = 90,
        extra: Map<String, Any?> = emptyMap(),
    ) = create("time-entries", who, mapOf("memberId" to who.sub, "jobId" to job, "date" to "2020-03-10", "minutes" to minutes) + extra)

    private fun values(
        who: Member,
        query: String = week,
    ): List<JsonNode> = get("time-values?$query", who).body!!["items"].toList()

    @Test
    fun `only a partner sets rounding and rates, everyone reads the billable ones and only a partner reads costs`() {
        val firm = newFirm()
        val partner = partner(firm)
        val me = accountant(firm)
        joined(me)
        put("time-settings/rounding", me, null, mapOf("minutes" to 15, "mode" to "up")).status shouldBe 403
        put("time-settings/members/${me.sub}", me, null, mapOf("billableRate" to 50)).status shouldBe 403
        put("time-settings/services/vat", me, null, mapOf("billableRate" to 50)).status shouldBe 403
        setRate(partner, me, 80.0, 30.5)
        put("time-settings/services/vat", partner, null, mapOf("billableRate" to 70, "billable" to true)).status shouldBe 204

        val seen = get("time-settings", me).body!!
        seen["canManage"].asBoolean() shouldBe false
        seen["members"][0]["billableRate"].asText() shouldBe "80.00"
        seen["members"][0].has("costRate") shouldBe false
        seen["services"][0]["billableRate"].asText() shouldBe "70.00"
        seen["currency"].asText() shouldBe "EUR"
        seen["roundingMinutes"].asInt() shouldBe 1

        val managed = get("time-settings", partner).body!!
        managed["canManage"].asBoolean() shouldBe true
        managed["members"][0]["costRate"].asText() shouldBe "30.50"
        put("time-settings/members/${me.sub}", partner, null, mapOf("costRate" to 20.5)).status shouldBe 204
        get("time-settings", partner).body!!["members"][0]["billableRate"] shouldBe null
        put("time-settings/members/${me.sub}", partner, null, mapOf<String, Any?>()).status shouldBe 204
        get("time-settings", partner).body!!["members"].size() shouldBe 0
    }

    @Test
    fun `rates are checked and a member's rates need an active member of the firm`() {
        val firm = newFirm()
        val partner = partner(firm)
        val me = accountant(firm)
        joined(me)
        put("time-settings/members/${me.sub}", partner, null, mapOf("billableRate" to -1)).body!!["errors"][0]["code"].asText() shouldBe
            "invalid"
        put("time-settings/members/${me.sub}", partner, null, mapOf("billableRate" to 1.234)).status shouldBe 400
        put("time-settings/members/${me.sub}", partner, null, mapOf("costRate" to 10001)).status shouldBe 400
        put("time-settings/members/${someone()}", partner, null, mapOf("billableRate" to 10)).status shouldBe 404
        put("time-settings/rounding", partner, null, mapOf("minutes" to 7, "mode" to "up")).status shouldBe 400
        put("time-settings/rounding", partner, null, mapOf("minutes" to 15, "mode" to "down")).status shouldBe 400
        put("time-settings/services/Not_A_Key", partner, null, mapOf("billableRate" to 10)).status shouldBe 400
    }

    @Test
    fun `an entry is valued at the member's rate, else the service's, and profit is billed value less cost`() {
        val firm = newFirm()
        val partner = partner(firm)
        val me = accountant(firm)
        val other = accountant(firm)
        joined(me)
        joined(other)
        val client = someone()
        val job = newJob(me, client)
        setRate(partner, me, 100.0, 40.0)
        put("time-settings/services/vat", partner, null, mapOf("billableRate" to 60)).status shouldBe 204

        entry(me, job.id).status shouldBe 201
        entry(other, job.id, 60).status shouldBe 201
        entry(me, job.id, 30, mapOf("billable" to false)).status shouldBe 201

        val row = values(partner).single()
        row["clientId"].asText() shouldBe client
        row["currency"].asText() shouldBe "BGN"
        row["billableMinutes"].asLong() shouldBe 150
        row["billableValue"].asText() shouldBe "210.00"
        row["wipValue"].asText() shouldBe "210.00"
        row["billedValue"].asText() shouldBe "0.00"
        row["cost"].asText() shouldBe "80.00"
        row["costedMinutes"].asLong() shouldBe 120
        row["unratedMinutes"].asLong() shouldBe 0

        val seen = values(me).single()
        seen["billableValue"].asText() shouldBe "210.00"
        seen.has("cost") shouldBe false
        seen.has("costedMinutes") shouldBe false

        inFirm(firm) { jdbc.sql("update job set status = 'invoiced' where id = ?::uuid").param(job.id).update() }
        val billed = values(partner).single()
        billed["billedValue"].asText() shouldBe "210.00"
        billed["wipValue"].asText() shouldBe "0.00"
        billed["billedMinutes"].asLong() shouldBe 150
    }

    @Test
    fun `a rate set later does not reprice logged time, editing keeps the rate it had and a delete takes the value away`() {
        val firm = newFirm()
        val partner = partner(firm)
        val me = accountant(firm)
        joined(me)
        val job = newJob(me)
        setRate(partner, me, 100.0, 50.0)
        val logged = entry(me, job.id, 60)
        setRate(partner, me, 200.0, 90.0)
        values(partner).single()["billableValue"].asText() shouldBe "100.00"

        val edited = patch("time-entries/${logged.id}", me, logged.ifMatch(), mapOf("minutes" to 120))
        edited.status shouldBe 200
        values(partner).single()["billableValue"].asText() shouldBe "200.00"
        values(partner).single()["cost"].asText() shouldBe "100.00"
        entry(me, job.id, 60).status shouldBe 201
        values(partner).single()["billableValue"].asText() shouldBe "400.00"

        delete("time-entries/${logged.id}", me, edited.ifMatch()).status shouldBe 204
        values(partner).single()["billableMinutes"].asLong() shouldBe 60
    }

    @Test
    fun `time with no rate is counted as unrated and a service can make its time not billable by default`() {
        val firm = newFirm()
        val partner = partner(firm)
        val me = accountant(firm)
        val job = newJob(me)
        put("time-settings/services/vat", partner, null, mapOf("billable" to false)).status shouldBe 204
        val logged = entry(me, job.id, 45)
        logged.body!!["data"]["billable"].asBoolean() shouldBe false
        entry(me, job.id, 30, mapOf("billable" to true)).body!!["data"]["billable"].asBoolean() shouldBe true
        val row = values(partner).single()
        row["billableMinutes"].asLong() shouldBe 30
        row["unratedMinutes"].asLong() shouldBe 30
        row["billableValue"].asText() shouldBe "0.00"
        startTimer(me, mapOf("jobId" to job.id)).body!!["timer"]["billable"].asBoolean() shouldBe false
    }

    @Test
    fun `values stay in their firm and leave out client groups the caller may not see`() {
        val firm = newFirm()
        val partner = partner(firm)
        val me = accountant(firm)
        joined(me)
        setRate(partner, me, 100.0, 40.0)
        val open = newJob(me)
        val client = someone()
        val hidden = newJob(me, client)
        entry(me, open.id, 60)
        entry(me, hidden.id, 60)
        values(partner).size shouldBe 2
        restrict(firm, client, partner.sub)
        values(me).size shouldBe 1
        values(partner).size shouldBe 2

        val stranger = partner(newFirm())
        values(stranger).size shouldBe 0
        get("time-values?from=2020-12-31&to=2020-01-01", partner).status shouldBe 400
        get("time-values?from=2020-01-01&to=2022-01-01", partner).status shouldBe 400
        get("time-values?$week", member(firm, "read-only")).status shouldBe 200
    }

    @Test
    fun `events and the entry carry no rates or amounts`() {
        val firm = newFirm()
        val partner = partner(firm)
        val me = accountant(firm)
        joined(me)
        val job = newJob(me)
        setRate(partner, me, 100.0, 40.0)
        val logged = entry(me, job.id)
        val event = outboxWhere("work.time_entry.changed.v1", "timeEntryId", logged.id).single()
        event.fieldNames().asSequence().none {
            it.contains(
                "rate",
                true,
            ) ||
                it.contains("cost", true) ||
                it.contains("amount", true)
        } shouldBe
            true
        logged.body!!["data"]
            .fieldNames()
            .asSequence()
            .none { it.contains("rate", true) || it.contains("cost", true) } shouldBe true
        logged.body!!["data"]["source"].asText() shouldBe "manual"
        create("time-entries", me, mapOf("memberId" to me.sub, "date" to "2020-03-10", "minutes" to 10, "source" to "timer"))
            .body!!["data"]["source"]
            .asText() shouldBe "manual"
    }
}
