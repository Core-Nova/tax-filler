package bg.taxfiller.insights

import bg.taxfiller.messaging.ConversationEvents
import bg.taxfiller.messaging.MessageReceived
import bg.taxfiller.messaging.ReplySent
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import java.time.Instant
import java.util.UUID

/**
 * AF26: reply times, from a client's message to the firm's first reply after it, per member and week, with the median and
 * the 90th percentile, from `conversation.message.received.v1` and `conversation.reply.sent.v1`.
 */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, REPORTS_ON])
@AutoConfigureMockMvc
@Import(TestBeans::class)
class ReplyTimesReportTest : InsightsTestBase() {
    private fun rows(answer: Answer) = answer.body!!["rows"].toList()

    private fun hoursAgo(hours: Long): Instant = TEST_NOW.minusSeconds(hours * 3600)

    private fun asked(
        firm: String,
        thread: UUID,
        at: Instant,
        messageId: UUID = UUID.randomUUID(),
    ) = deliver(
        ConversationEvents.MESSAGE_RECEIVED,
        MessageReceived(UUID.randomUUID(), at, UUID.fromString(firm), null, messageId, thread, null, "email"),
    )

    private fun replied(
        firm: String,
        thread: UUID,
        who: Member,
        at: Instant,
    ) = deliver(
        ConversationEvents.REPLY_SENT,
        ReplySent(UUID.randomUUID(), at, UUID.fromString(firm), who.sub, UUID.randomUUID(), thread, null, who.sub, "chat"),
    )

    @Test
    fun `the first reply after a client's message counts, per member and week, with median and 90th percentile`() {
        val firm = newFirm()
        val partner = partner(firm)
        val me = accountant(firm)
        val other = accountant(firm)
        val first = UUID.randomUUID()
        val second = UUID.randomUUID()
        val lastWeek = UUID.randomUUID()
        // thread one: two client messages, the reply counts from the first (2 h); a second reply with nothing asked does not count
        val repeated = UUID.randomUUID()
        asked(firm, first, hoursAgo(10), repeated)
        asked(firm, first, hoursAgo(10), repeated)
        asked(firm, first, hoursAgo(9))
        replied(firm, first, me, hoursAgo(8))
        replied(firm, first, me, hoursAgo(7))
        // then the client asks again and a colleague answers after 4 h
        asked(firm, first, hoursAgo(6))
        replied(firm, first, other, hoursAgo(2))
        // thread two: the reply arrives before the question it answers (1 h)
        replied(firm, second, me, hoursAgo(4))
        asked(firm, second, hoursAgo(5))
        // last week (Friday): 1 h
        asked(firm, lastWeek, hoursAgo(73))
        replied(firm, lastWeek, me, hoursAgo(72))

        val answer = read("reports/reply-times", partner)
        answer.status shouldBe 200
        val mine = rows(answer).filter { it["memberId"].asText() == me.sub }
        mine.map { it["weekStart"].asText() } shouldBe listOf("2026-06-08", "2026-06-15")
        mine.map { it["replies"].asInt() } shouldBe listOf(1, 2)
        mine[1]["medianHours"].asText() shouldBe "1.50"
        mine[1]["p90Hours"].asText() shouldBe "1.90"
        val theirs = rows(answer).single { it["memberId"].asText() == other.sub }
        theirs["medianHours"].asText() shouldBe "4.00"
        val totals = answer.body!!["totals"]
        totals["replies"].asText() shouldBe "4"
        totals["medianHours"].asText() shouldBe "1.50"
        totals["p90Hours"].asText() shouldBe "3.40"

        // a role without firm.manage reads its own rows only
        val own = read("reports/reply-times", me)
        rows(own).map { it["memberId"].asText() }.distinct() shouldBe listOf(me.sub)
        own.body!!["totals"]["replies"].asText() shouldBe "3"
        own.body!!["totals"]["p90Hours"].asText() shouldBe "1.80"
        read("reports/reply-times?member=${other.sub}", me).code shouldBe "permission_missing"
    }

    @Test
    fun `a period with no replies has no rows and zero totals`() {
        val firm = newFirm()
        val partner = partner(firm)
        asked(firm, UUID.randomUUID(), hoursAgo(1))
        val answer = read("reports/reply-times", partner)
        rows(answer).shouldBeEmpty()
        answer.body!!["totals"]["replies"].asText() shouldBe "0"
        answer.body!!["totals"]["medianHours"].asText() shouldBe "0.00"
    }
}
