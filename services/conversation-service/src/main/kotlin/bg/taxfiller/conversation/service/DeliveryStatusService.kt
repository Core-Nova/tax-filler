package bg.taxfiller.conversation.service

import bg.taxfiller.conversation.model.DeliveryReport
import bg.taxfiller.conversation.model.DeliveryReportReader
import bg.taxfiller.conversation.model.MailSignal
import bg.taxfiller.conversation.repository.DeliveryEvents
import java.time.Clock

/** What the delivery webhook reads with: the signature check, the payload adapter and the event store. */
data class DeliveryPorts(
    val check: WebhookSignatureCheck,
    val reader: DeliveryReportReader,
    val events: DeliveryEvents,
)

/**
 * The provider's delivery-event webhook (AX08, `POST /v1/inbound/delivery-events`). Before the body is read: size,
 * signature under the delivery secret and time ([WebhookSignatureCheck]; 413, 401). Then the provider adapter reads the
 * events (400) and each is applied in its own firm transaction: its message id leads to the firm and mail through the
 * select-only policy (an unknown id, or a firm with `firm.mail` off, does nothing and answers the same as a known one),
 * the event id is claimed once (a repeat does nothing), and [MailDeliveryMoves] applies it by [DeliveryPrecedence].
 * `opened` is taken only while [acceptOpened] (config `taxfiller.conversation.delivery.accept-opened`); this service
 * adds no tracking to outgoing mail. Nothing of an event is logged.
 */
class DeliveryStatusService(
    private val transactions: FirmTransactions,
    private val ports: DeliveryPorts,
    private val moves: MailDeliveryMoves,
    private val acceptOpened: Boolean,
    private val clock: Clock,
) {
    fun receive(
        signed: String?,
        timestamp: String?,
        body: ByteArray,
    ) {
        ports.check.verify(signed, timestamp, body)
        ports.reader.read(body).forEach(::apply)
    }

    private fun apply(report: DeliveryReport) {
        if (report.signal == MailSignal.OPENED && !acceptOpened) return
        val route = transactions.withoutFirm { ports.events.route(report.providerMessageId) } ?: return
        if (!moves.on(route.firmId)) return
        transactions.inFirm(route.firmId) {
            if (ports.events.claim(route.firmId, route.mailId, report, clock.instant())) {
                moves.apply(route.firmId, route.mailId, MailSignalAt(report.signal, report.occurredAt, report.bounceClass))
            }
        }
    }
}
