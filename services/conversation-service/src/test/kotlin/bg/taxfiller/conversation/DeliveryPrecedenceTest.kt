package bg.taxfiller.conversation

import bg.taxfiller.conversation.model.DeliveryOutcome
import bg.taxfiller.conversation.model.DeliveryOutcome.Ignore
import bg.taxfiller.conversation.model.DeliveryOutcome.Move
import bg.taxfiller.conversation.model.DeliveryOutcome.Stamp
import bg.taxfiller.conversation.model.DeliveryPrecedence
import bg.taxfiller.conversation.model.MailKind
import bg.taxfiller.conversation.model.MailSignal
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

/** AX08: the one table of what a delivery signal does to a mail in each status ([DeliveryPrecedence]). */
class DeliveryPrecedenceTest {
    private val stampDelivered = Stamp(DeliveryPrecedence.DELIVERED_AT)
    private val open = Move("open", MailKind.OPENED, DeliveryPrecedence.OPENED_AT)
    private val bounce = Move("bounce", MailKind.BOUNCED, DeliveryPrecedence.BOUNCED_AT)
    private val reply = Move("reply", MailKind.REPLIED, null)

    private val table: Map<String, Map<MailSignal, DeliveryOutcome>> =
        mapOf(
            MailKind.DRAFT to all(Ignore),
            MailKind.SCHEDULED to all(Ignore),
            MailKind.SENT to row(stampDelivered, open, bounce, reply),
            MailKind.OPENED to row(stampDelivered, Ignore, bounce, reply),
            MailKind.REPLIED to row(stampDelivered, Ignore, Ignore, Ignore),
            MailKind.BOUNCED to all(Ignore),
            MailKind.SEND_CHECK to all(Ignore),
        )

    private fun all(outcome: DeliveryOutcome) = MailSignal.entries.associateWith { outcome }

    private fun row(
        delivered: DeliveryOutcome,
        opened: DeliveryOutcome,
        bounced: DeliveryOutcome,
        replied: DeliveryOutcome,
    ) = mapOf(MailSignal.DELIVERED to delivered, MailSignal.OPENED to opened, MailSignal.BOUNCED to bounced, MailSignal.REPLIED to replied)

    @Test
    fun `every status and signal has the outcome of the table`() {
        MailKind.machine.statuses shouldBe table.keys
        table.forEach { (status, row) ->
            row.forEach { (signal, expected) -> DeliveryPrecedence.outcome(status, signal, delivered = false) shouldBe expected }
        }
    }

    @Test
    fun `delivered stamps once and never moves`() {
        MailKind.SENT_STATUSES.forEach { DeliveryPrecedence.outcome(it, MailSignal.DELIVERED, delivered = true) shouldBe Ignore }
    }

    @Test
    fun `any two signals end in the same status whichever arrives first`() {
        val signals = listOf(MailSignal.OPENED, MailSignal.BOUNCED, MailSignal.DELIVERED)
        signals.forEach { first ->
            signals.forEach { second ->
                end(listOf(first, second)) shouldBe end(listOf(second, first))
            }
        }
    }

    private fun end(signals: List<MailSignal>): String =
        signals.fold(MailKind.SENT) { status, signal ->
            when (val outcome = DeliveryPrecedence.outcome(status, signal, delivered = false)) {
                is Move -> outcome.to
                else -> status
            }
        }

    @Test
    fun `the wire knows the three provider types and not replied`() {
        MailSignal.ofWire("delivered") shouldBe MailSignal.DELIVERED
        MailSignal.ofWire("bounced") shouldBe MailSignal.BOUNCED
        MailSignal.ofWire("opened") shouldBe MailSignal.OPENED
        MailSignal.ofWire("replied") shouldBe null
    }
}
