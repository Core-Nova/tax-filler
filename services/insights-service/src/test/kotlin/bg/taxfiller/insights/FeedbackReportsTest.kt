package bg.taxfiller.insights

import bg.taxfiller.messaging.ConversationEvents
import bg.taxfiller.messaging.FeedbackRated
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import java.time.Instant
import java.util.UUID

/** AF43: satisfaction per member and per client group from conversation-service's ratings. */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, FEEDBACK_ON])
@AutoConfigureMockMvc
@Import(TestBeans::class)
class FeedbackReportsTest : InsightsTestBase() {
    private fun rate(
        firm: String,
        client: String,
        member: String?,
        score: Int,
        stamp: Pair<Instant, UUID> = Instant.now() to UUID.randomUUID(),
    ): UUID {
        val (at, feedback) = stamp
        val event =
            FeedbackRated(
                UUID.randomUUID(),
                at,
                UUID.fromString(firm),
                someone(),
                feedback,
                if (score == 4) "message" else "job",
                UUID.randomUUID(),
                UUID.fromString(client),
                member,
                score,
            )
        deliver(ConversationEvents.FEEDBACK_RATED, event)
        return feedback
    }

    private fun report(
        who: Member,
        name: String,
        query: String = "",
    ) = read("reports/$name$query", who)

    private fun rows(answer: Answer) = answer.body!!["rows"].toList()

    @Test
    fun `satisfaction per member averages the scores of the period and counts good and poor ratings`() {
        val firm = newFirm()
        val partner = partner(firm)
        val ann = accountant(firm)
        val bob = accountant(firm)
        val client = someone()
        rate(firm, client, ann.sub, 5)
        rate(firm, client, ann.sub, 4)
        rate(firm, client, ann.sub, 2)
        rate(firm, client, bob.sub, 3)
        rate(firm, client, null, 1)
        rate(firm, client, bob.sub, 1, Instant.now().minusSeconds(40 * 86_400) to UUID.randomUUID())

        val answer = report(partner, "satisfaction-by-member")
        answer.status shouldBe 200
        val lines = rows(answer).associateBy { it["memberId"].asText() }
        lines[ann.sub]!!["ratings"].asInt() shouldBe 3
        lines[ann.sub]!!["average"].asText() shouldBe "3.67"
        lines[ann.sub]!!["positive"].asInt() shouldBe 2
        lines[ann.sub]!!["negative"].asInt() shouldBe 1
        lines[bob.sub]!!["ratings"].asInt() shouldBe 1
        lines.size shouldBe 2
        answer.body!!["totals"]["ratings"].asText() shouldBe "4"
        answer.body!!["totals"]["average"].asText() shouldBe "3.50"
        answer.toString() shouldNotContain "comment"

        val period = "?from=${today.minusDays(60)}&to=${today.minusDays(30)}"
        rows(report(partner, "satisfaction-by-member", period)).single()["average"].asText() shouldBe "1.00"
        rows(report(partner, "satisfaction-by-member", "?member=${bob.sub}")).single()["ratings"].asInt() shouldBe 1
    }

    @Test
    fun `satisfaction per client group, a changed rating replaces the earlier one, restricted clients stay hidden`() {
        val firm = newFirm()
        val partner = partner(firm)
        val me = accountant(firm)
        val open = someone()
        val hidden = someone()
        restrict(firm, hidden, someone())
        val changed = rate(firm, open, me.sub, 2, Instant.now().minusSeconds(600) to UUID.randomUUID())
        rate(firm, open, me.sub, 4)
        rate(firm, hidden, me.sub, 1)
        rate(firm, open, me.sub, 5, Instant.now().minusSeconds(3600) to changed)
        rate(firm, open, me.sub, 1, Instant.now().minusSeconds(86_400) to changed)

        val answer = report(partner, "satisfaction-by-client")
        rows(report(me, "satisfaction-by-client")).single()["average"].asText() shouldBe "3.00"
        rate(firm, open, me.sub, 5, Instant.now().plusSeconds(5) to changed)
        val line = rows(report(me, "satisfaction-by-client")).single()
        line["clientId"].asText() shouldBe open
        line["ratings"].asInt() shouldBe 2
        line["average"].asText() shouldBe "4.50"
        rows(answer).size shouldBe 2
        rows(report(partner, "satisfaction-by-client", "?client=$open")).single()["ratings"].asInt() shouldBe 2
        rows(report(partner, "satisfaction-by-client", "?client=${someone()}")).shouldBeEmpty()
    }

    @Test
    fun `a role without firm_manage reads only its own ratings, another member is 403`() {
        val firm = newFirm()
        val partner = partner(firm)
        val me = accountant(firm)
        val other = accountant(firm)
        val client = someone()
        rate(firm, client, me.sub, 5)
        rate(firm, client, other.sub, 1)

        rows(report(partner, "satisfaction-by-member")).size shouldBe 2
        rows(report(me, "satisfaction-by-member")).single()["memberId"].asText() shouldBe me.sub
        rows(report(me, "satisfaction-by-client")).single()["average"].asText() shouldBe "5.00"
        report(me, "satisfaction-by-member", "?member=${other.sub}").code shouldBe "permission_missing"
        report(me, "satisfaction-by-client", "?member=${other.sub}").status shouldBe 403
    }
}
