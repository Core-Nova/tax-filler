package bg.taxfiller.insights

import bg.taxfiller.common.WeekCapacity
import bg.taxfiller.messaging.FirmEvents
import bg.taxfiller.messaging.SearchDocChanged
import bg.taxfiller.messaging.SearchEvents
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.util.UUID

/** `GET /v1/planner` (the week per day and each member's capacity) and `GET /v1/search` (the search index), filtered by access. */
class PlannerAndSearchTest : InsightsTestBase() {
    private fun indexed(
        firm: String,
        type: String,
        label: String?,
        clientId: String? = null,
        docId: String = someone(),
    ): String {
        val subject = if (label == null) SearchEvents.DOC_REMOVED else SearchEvents.DOC_UPSERTED
        val event =
            SearchDocChanged(
                UUID.randomUUID(),
                TEST_NOW,
                UUID.fromString(firm),
                null,
                type,
                UUID.fromString(docId),
                clientId?.let(UUID::fromString),
                "active",
                label,
            )
        deliver(subject, event)
        return docId
    }

    private fun search(
        who: Member,
        query: String,
    ): Answer = read("search?$query", who)

    private fun ids(answer: Answer) = answer.body!!["items"].map { it["id"].asText() }

    @Test
    fun `the planner shows the week's due jobs, deadlines and absences per day, and each member's capacity`() {
        val firm = newFirm()
        val partner = partner(firm)
        val me = accountant(firm)
        val monday = WeekCapacity.mondayOf(today)
        away(firm, joined(me), monday.plusDays(3), monday.plusDays(8))
        val client = someone()
        val jobId = someone()
        planned(firm, PlanSpec(jobId, client, me.sub, monday.plusDays(1), "6.5"))
        planned(firm, PlanSpec(someone(), client, me.sub, monday.plusDays(9), "3"))

        val week = read("planner?week=$today", partner)
        week.status shouldBe 200
        week.body!!["weekStart"].asText() shouldBe monday.toString()
        week.body!!["weekEnd"].asText() shouldBe monday.plusDays(6).toString()
        week.body!!["items"].map { "${it["kind"].asText()}@${it["date"].asText()}" } shouldContainExactly
            listOf("job_due@${monday.plusDays(1)}") + (3L..6L).map { "absence@${monday.plusDays(it)}" }
        week.body!!["items"][0]["refId"].asText() shouldBe jobId
        week.body!!["items"][0]["memberId"].asText() shouldBe me.sub
        val capacity = week.body!!["capacity"].single()
        capacity["memberId"].asText() shouldBe me.sub
        capacity["capacityHours"].asText() shouldBe "24.00"
        capacity["absenceHours"].asText() shouldBe "16.00"
        capacity["plannedHours"].asText() shouldBe "6.50"

        restrict(firm, client, partner.sub)
        read("planner", accountant(firm)).body!!["items"].none { it["kind"].asText() == "job_due" } shouldBe true
        read("planner?week=yesterday", partner).code shouldBe "invalid_week"
        read("planner", member(firm, "reception")).status shouldBe 403
        read("planner", partner(newFirm())).body!!["items"].toList().shouldBeEmpty()
    }

    @Test
    fun `a removed absence leaves the planner, and neither a repeat nor a late announcement brings it back`() {
        val firm = newFirm()
        val partner = partner(firm)
        val me = accountant(firm)
        val monday = WeekCapacity.mondayOf(today)
        val membership = joined(me)
        val gone = away(firm, membership, monday, monday.plusDays(1))
        away(firm, membership, monday.plusDays(2), monday.plusDays(2))
        absenceHours(partner) shouldBe "24.00"

        back(gone, UUID.fromString(newFirm()))
        absenceHours(partner) shouldBe "24.00"
        back(gone)
        back(gone)
        deliver(FirmEvents.ABSENCE_SET, gone)
        absenceHours(partner) shouldBe "8.00"
        read("planner", partner).body!!["items"].size() shouldBe 1

        val early = gone.copy(eventId = UUID.randomUUID(), absenceId = UUID.randomUUID(), occurredAt = TEST_NOW)
        back(early)
        deliver(FirmEvents.ABSENCE_SET, early.copy(occurredAt = TEST_NOW))
        absenceHours(partner) shouldBe "8.00"
    }

    private fun absenceHours(who: Member): String =
        read("planner?week=$today", who)
            .body!!["capacity"]
            .single()["absenceHours"]
            .asText()

    @Test
    fun `search matches names without accents and case, by type, and never a removed record or a hidden client`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        val bulgarian = indexed(firm, "client", "Иванова Консулт ЕООД", client, client)
        val latin = indexed(firm, "entity", "Café Müller OOD", client)
        val hidden = someone()
        val secret = indexed(firm, "client", "Иванов и син", hidden, hidden)
        restrict(firm, hidden, partner.sub)

        val found = search(partner, "q=иванов")
        found.status shouldBe 200
        ids(found).toSet() shouldBe setOf(bulgarian, secret)
        found.body!!["items"][0]["label"].asText().startsWith("Иванов") shouldBe true
        ids(search(accountant(firm), "q=ИВАНОВ")) shouldContainExactly listOf(bulgarian)
        ids(search(partner, "q=cafe%20muller")) shouldContainExactly listOf(latin)
        ids(search(partner, "q=muler")) shouldContainExactly listOf(latin)
        ids(search(partner, "q=иванов&type=entity")).shouldBeEmpty()
        ids(search(partner, "q=иванов&limit=1")).size shouldBe 1
        indexed(firm, "entity", null, client, latin)
        ids(search(partner, "q=cafe")).shouldBeEmpty()
        ids(search(partner(newFirm()), "q=иванов")).shouldBeEmpty()
        ids(search(member(firm, "reception"), "q=иванова")) shouldContainExactly listOf(bulgarian)

        search(partner, "q=a").code shouldBe "query_too_short"
        search(partner, "q=ab&type=planet").code shouldBe "invalid_type"
        search(partner, "q=ab&limit=99").code shouldBe "invalid_limit"
    }

    @Test
    fun `a conversation thread is found by its neutral label with its client, and a restricted client's thread only by its members`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        val hidden = someone()
        val open = indexed(firm, "thread", "Conversation", client)
        val secret = indexed(firm, "thread", "Conversation", hidden)
        restrict(firm, hidden, partner.sub)

        val found = search(partner, "q=conversation&type=thread")
        found.status shouldBe 200
        ids(found).toSet() shouldBe setOf(open, secret)
        found.body!!["items"].first { it["id"].asText() == open }["clientId"].asText() shouldBe client
        ids(search(accountant(firm), "q=conversation")) shouldContainExactly listOf(open)
        indexed(firm, "thread", null, hidden, secret)
        ids(search(partner, "q=conversation")) shouldContainExactly listOf(open)
    }
}
