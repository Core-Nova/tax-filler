package bg.taxfiller.identity.event

import bg.taxfiller.identity.config.IdentityProperties
import bg.taxfiller.identity.service.PhoneCodeNotifier
import bg.taxfiller.messaging.CommandPublisher
import com.fasterxml.jackson.databind.ObjectMapper
import org.slf4j.LoggerFactory
import org.springframework.transaction.support.TransactionSynchronization
import org.springframework.transaction.support.TransactionSynchronizationManager
import java.util.UUID

/** The recipient of a text: the account it is filed under and the number to deliver to (never stored or logged there). */
data class TextRecipient(
    val userId: UUID,
    val phone: String,
) {
    override fun toString(): String = "TextRecipient(userId=$userId)"
}

/**
 * The payload of `notify.sms.requested` (AF21, `contracts/asyncapi/events.yaml` `TextRequested`): a fixed template of
 * notification-service's text catalogue and its allowed params only. Never prints the number or the params.
 */
data class TextRequested(
    val messageId: String,
    val template: String,
    val locale: String,
    val recipient: TextRecipient,
    val params: Map<String, String>,
    val reason: String,
) {
    override fun toString(): String = "TextRequested(messageId=$messageId, template=$template)"
}

/**
 * Publishes `notify.sms.requested` with the template `verify_phone` and the param `code` after the surrounding
 * transaction commits (at once without one), so a rolled-back request texts nothing. No outbox, as for the verification
 * e-mail: if NATS is away the code is lost and the person asks for another (limited). A failed publish is logged with the
 * account id and the kind of failure only.
 */
class NotifyPhoneCodeNotifier(
    private val publisher: CommandPublisher,
    private val json: ObjectMapper,
    private val props: IdentityProperties,
) : PhoneCodeNotifier {
    private val log = LoggerFactory.getLogger(NotifyPhoneCodeNotifier::class.java)

    override fun sendCode(
        userId: UUID,
        number: String,
        code: String,
    ) {
        val command =
            TextRequested(
                messageId = UUID.randomUUID().toString(),
                template = TEMPLATE,
                locale = props.defaultLocale,
                recipient = TextRecipient(userId, number),
                params = mapOf("code" to code),
                reason = REASON,
            )
        if (!TransactionSynchronizationManager.isSynchronizationActive()) {
            publish(command)
            return
        }
        TransactionSynchronizationManager.registerSynchronization(AfterCommit(this, command))
    }

    internal fun publish(command: TextRequested) {
        runCatching { publisher.publish(SUBJECT, command.messageId, json.writeValueAsBytes(command)) }
            .onFailure { log.warn("phone code text not published user={} error={}", command.recipient.userId, it.javaClass.simpleName) }
    }

    /** Publishes [command] once the transaction has committed. */
    private class AfterCommit(
        private val notifier: NotifyPhoneCodeNotifier,
        private val command: TextRequested,
    ) : TransactionSynchronization {
        override fun afterCommit() = notifier.publish(command)
    }

    companion object {
        /** The text command of notification-service (stream NOTIFY, which takes `notify.>`). */
        const val SUBJECT = "notify.sms.requested"
        const val TEMPLATE = "verify_phone"
        const val REASON = "phone.verification"
    }
}
