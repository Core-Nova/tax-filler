package bg.taxfiller.notification.mapper

import bg.taxfiller.messaging.EmailRequested
import bg.taxfiller.notification.model.EmailRequest
import bg.taxfiller.notification.model.MalformedCommandException

/** Maps the `notify.email.requested` payload to the domain request. */
class EmailRequestMapper {
    /** A message id that cannot be a key in the log makes the command unusable, so it counts as malformed. */
    fun toRequest(command: EmailRequested): EmailRequest {
        if (!MESSAGE_ID.matches(command.messageId)) throw MalformedCommandException()
        return EmailRequest(
            messageId = command.messageId,
            template = command.template,
            locale = command.locale,
            userId = command.recipient.userId,
            email = command.recipient.email,
            params = command.params,
            reason = command.reason,
        )
    }

    private companion object {
        val MESSAGE_ID = Regex("^[A-Za-z0-9._:-]{8,100}$")
    }
}
