package bg.taxfiller.insights

import bg.taxfiller.messaging.ConversationEvents
import bg.taxfiller.messaging.RequestCompleted
import bg.taxfiller.messaging.RequestSent
import bg.taxfiller.messaging.TriageItemChanged
import bg.taxfiller.messaging.TriageItemCreated
import bg.taxfiller.messaging.WorkEvents
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** AF26: overdue work, deadlines in the next 30 days, clients waiting on documents and response times. */
class FirmReportsTest : InsightsTestBase() {
    private fun report(
        who: Member,
        name: String,
        query: String = "",
    ) = read("reports/$name$query", who)

    private fun rows(answer: Answer) = answer.body!!["rows"].toList()

    private fun request(
        firm: String,
        client: String,
        id: String,
        sent: Boolean,
        at: Instant,
    ) {
        val (firmId, clientId, requestId) = Triple(UUID.fromString(firm), UUID.fromString(client), UUID.fromString(id))
        if (sent) {
            deliver(WorkEvents.REQUEST_SENT, RequestSent(UUID.randomUUID(), at, firmId, null, requestId, clientId))
        } else {
            deliver(WorkEvents.REQUEST_COMPLETED, RequestCompleted(UUID.randomUUID(), at, firmId, null, requestId, clientId))
        }
    }

    private fun triage(
        firm: String,
        item: String,
        status: String,
        who: Member,
        at: Instant,
    ) = deliver(
        ConversationEvents.TRIAGE_ITEM_CHANGED,
        TriageItemChanged(UUID.randomUUID(), at, UUID.fromString(firm), who.sub, UUID.fromString(item), status, who.sub, null),
    )

    @Test
    fun `overdue work lists open jobs past their due date and deadlines-upcoming the next 30 days`() {
        val firm = newFirm()
        val partner = partner(firm)
        val me = accountant(firm)
        val client = someone()
        val late = job(firm, JobSpec(client, "in_progress", me.sub, due = today.minusDays(3)))
        job(firm, JobSpec(client, "filed", me.sub, due = today.minusDays(9)))
        job(firm, JobSpec(client, "in_progress", me.sub, due = today))
        val soon = job(firm, JobSpec(client, "waiting", me.sub, due = today.plusDays(30)))
        job(firm, JobSpec(client, "waiting", me.sub, due = today.plusDays(31)))

        val overdue = report(partner, "overdue-work")
        overdue.status shouldBe 200
        val line = rows(overdue).single()
        line["jobId"].asText() shouldBe late
        line["daysLeft"].asInt() shouldBe -3
        line["assigneeId"].asText() shouldBe me.sub
        overdue.body!!["totals"]["oldestDaysOverdue"].asText() shouldBe "3"

        val upcoming = rows(report(partner, "deadlines-upcoming"))
        upcoming.map { it["daysLeft"].asInt() } shouldBe listOf(0, 30)
        upcoming.last()["jobId"].asText() shouldBe soon
        report(partner, "deadlines-upcoming", "?member=${someone()}").let { rows(it).shouldBeEmpty() }
    }

    @Test
    fun `a role without firm_manage reads only its own rows of the member reports`() {
        val firm = newFirm()
        val partner = partner(firm)
        val me = accountant(firm)
        val other = accountant(firm)
        val client = someone()
        job(firm, JobSpec(client, "in_progress", me.sub, due = today.minusDays(1)))
        job(firm, JobSpec(client, "in_progress", other.sub, due = today.minusDays(2)))

        rows(report(partner, "overdue-work")).size shouldBe 2
        rows(report(me, "overdue-work")).single()["assigneeId"].asText() shouldBe me.sub
        report(me, "overdue-work", "?member=${other.sub}").code shouldBe "permission_missing"
        report(me, "workload", "?member=${other.sub}").status shouldBe 403
        report(me, "workload").status shouldBe 200
    }

    @Test
    fun `documents waiting counts open requests per client group until all are completed, and a reopening waits again`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        val hidden = someone()
        restrict(firm, hidden, someone())
        val first = someone()
        val second = someone()
        request(firm, client, first, true, Instant.now().minusSeconds(5 * 86_400))
        request(firm, client, second, true, Instant.now().minusSeconds(2 * 86_400))
        request(firm, hidden, someone(), true, Instant.now().minusSeconds(86_400))

        // a restricted client group the caller is not assigned to is left out, as everywhere else
        val outsider = report(accountant(firm), "documents-waiting")
        rows(outsider).map { it["clientId"].asText() } shouldBe listOf(client)
        report(partner, "documents-waiting").body!!["totals"]["clients"].asText() shouldBe "2"
        val answer = report(partner, "documents-waiting", "?client=$client")
        answer.status shouldBe 200
        rows(answer).single()["openRequests"].asInt() shouldBe 2
        rows(answer).single()["waitingDays"].asInt() shouldBe 5
        answer.body!!["totals"]["requests"].asText() shouldBe "2"
        rows(report(partner, "documents-waiting", "?client=${someone()}")).shouldBeEmpty()

        request(firm, client, first, false, Instant.now().minusSeconds(3600))
        val mine = "?client=$client"
        rows(report(partner, "documents-waiting", mine)).single()["openRequests"].asInt() shouldBe 1
        request(firm, client, second, false, Instant.now())
        rows(report(partner, "documents-waiting", mine)).shouldBeEmpty()
        request(firm, client, second, true, Instant.now().plusSeconds(60))
        rows(report(partner, "documents-waiting", mine)).single()["openRequests"].asInt() shouldBe 1
        // an older event arriving late changes nothing
        request(firm, client, second, false, Instant.now().minusSeconds(86_400))
        rows(report(partner, "documents-waiting", mine)).single()["openRequests"].asInt() shouldBe 1
    }

    @Test
    fun `response times average the hours from arrival to done per assignee and count items still waiting`() {
        val firm = newFirm()
        val partner = partner(firm)
        val me = accountant(firm)
        val start = Instant.now().minusSeconds(10 * 3600)
        val fast = someone()
        val slow = someone()
        val open = someone()
        listOf(fast, slow, open).forEach {
            deliver(
                ConversationEvents.TRIAGE_ITEM_CREATED,
                TriageItemCreated(UUID.randomUUID(), start, UUID.fromString(firm), null, UUID.fromString(it), "email"),
            )
        }
        triage(firm, fast, "assigned", me, start.plusSeconds(60))
        triage(firm, fast, "done", me, start.plusSeconds(2 * 3600))
        triage(firm, slow, "assigned", me, start.plusSeconds(60))
        triage(firm, slow, "done", me, start.plusSeconds(6 * 3600))
        triage(firm, open, "assigned", me, start.plusSeconds(120))
        // a change that arrives before its creation still counts, and a stale "assigned" after "done" does not undo it
        triage(firm, slow, "assigned", me, start.plusSeconds(120))

        val answer = report(partner, "response-times")
        answer.status shouldBe 200
        val line = rows(answer).single()
        line["memberId"].asText() shouldBe me.sub
        line["handled"].asInt() shouldBe 2
        line["averageHours"].asText() shouldBe "4.00"
        line["medianHours"].asText() shouldBe "4.00"
        line["waiting"].asInt() shouldBe 1
        answer.body!!["totals"]["handled"].asText() shouldBe "2"

        val other = accountant(firm)
        rows(report(other, "response-times")).shouldBeEmpty()
        rows(report(me, "response-times")).single()["handled"].asInt() shouldBe 2
        val yesterday = LocalDate.now().minusDays(3)
        rows(report(partner, "response-times", "?from=$yesterday&to=$yesterday")).single()["handled"].asInt() shouldBe 0
    }
}
