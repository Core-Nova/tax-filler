package bg.taxfiller.filing.client

import bg.taxfiller.messaging.CommandPublisher
import bg.taxfiller.messaging.EmailRequested
import bg.taxfiller.messaging.NotifyContract
import com.fasterxml.jackson.databind.ObjectMapper
import org.slf4j.LoggerFactory

/** Asks notification-service to send an e-mail (`notify.email.requested`); filing-service never sends mail itself. */
interface EmailRequester {
    /** True when the command was handed over; false when it could not be (nothing is thrown). */
    fun request(command: EmailRequested): Boolean
}

class NatsEmailRequester(
    private val publisher: CommandPublisher,
    private val json: ObjectMapper,
) : EmailRequester {
    private val log = LoggerFactory.getLogger(NatsEmailRequester::class.java)

    override fun request(command: EmailRequested): Boolean =
        try {
            publisher.publish(NotifyContract.EMAIL_REQUESTED, command.messageId, json.writeValueAsBytes(command))
            true
        } catch (e: Exception) {
            log.warn(
                "email request not published template={} user={} error={}",
                command.template,
                command.recipient.userId,
                e.javaClass.simpleName,
            )
            false
        }
}
