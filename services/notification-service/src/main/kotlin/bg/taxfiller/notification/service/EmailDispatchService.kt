package bg.taxfiller.notification.service

import bg.taxfiller.notification.client.DeliveryEventPublisher
import bg.taxfiller.notification.client.EmailSender
import bg.taxfiller.notification.entity.MessageLogEntity
import bg.taxfiller.notification.model.EmailDeliveryException
import bg.taxfiller.notification.model.EmailRequest
import bg.taxfiller.notification.model.MessageStatus
import bg.taxfiller.notification.model.OutgoingEmail
import bg.taxfiller.notification.model.RefusedException
import bg.taxfiller.notification.repository.MessageLogRepository
import bg.taxfiller.notification.repository.Outcome
import org.slf4j.LoggerFactory
import java.time.Clock
import java.time.Instant

/**
 * Decides what happens to one email request: refuse it for good, skip it because it was already
 * handled, or render and send it. Idempotent by message id, so a redelivery never sends twice.
 */
class EmailDispatchService(
    private val composer: EmailComposer,
    private val sender: EmailSender,
    private val messageLog: MessageLogRepository,
    private val clock: Clock,
    private val events: DeliveryEventPublisher,
) {
    private val log = LoggerFactory.getLogger(EmailDispatchService::class.java)

    /** Returns normally when the message is sent, was handled before, or was refused; throws when it should be retried. */
    fun handle(request: EmailRequest) {
        val now = clock.instant()
        messageLog.insertIfAbsent(newEntry(request, now))
        if (messageLog.statusOf(request.messageId)?.isFinal == true) {
            log.info("message already handled id={}", request.messageId)
            return
        }
        messageLog.recordAttempt(request.messageId, now)
        val email =
            try {
                composer.compose(request)
            } catch (e: RefusedException) {
                messageLog.finish(request.messageId, MessageStatus.REFUSED, Outcome(failure = e.refusal.code), clock.instant())
                log.warn(
                    "message refused id={} template={} reason={}",
                    request.messageId,
                    request.template.take(MAX_LOGGED),
                    e.refusal.code,
                )
                return
            }
        deliver(request.messageId, email, request.template)
    }

    /** Called when the queue gives up on a message after its last delivery. */
    fun giveUp(messageId: String) {
        val before = messageLog.find(messageId)
        messageLog.finish(messageId, MessageStatus.DEAD, Outcome(failure = "gave_up"), clock.instant())
        log.error("message given up id={}", messageId)
        // a message that already ended (sent, refused) is not reported as failed
        if (before != null && !MessageStatus.fromCode(before.status).isFinal) events.failed(before.template)
    }

    private fun deliver(
        messageId: String,
        email: OutgoingEmail,
        template: String,
    ) {
        val providerId =
            try {
                sender.send(email)
            } catch (e: Exception) {
                messageLog.finish(messageId, MessageStatus.FAILED, Outcome(failure = e.javaClass.simpleName), clock.instant())
                log.warn("message not sent id={} error={}", messageId, e.javaClass.simpleName)
                throw EmailDeliveryException()
            }
        messageLog.finish(messageId, MessageStatus.SENT, Outcome(providerId = providerId), clock.instant())
        log.info("message sent id={}", messageId)
        events.sent(template)
    }

    private fun newEntry(
        request: EmailRequest,
        now: Instant,
    ) = MessageLogEntity(
        messageId = request.messageId,
        template = request.template.take(MAX_LOGGED),
        locale = request.locale.take(MAX_LOCALE),
        recipientUserId = request.userId,
        status = MessageStatus.PENDING.code,
        reason = request.reason.take(MAX_LOGGED),
        failure = null,
        providerId = null,
        attempts = 0,
        createdAt = now,
        updatedAt = now,
    )

    private companion object {
        const val MAX_LOGGED = 64
        const val MAX_LOCALE = 8
    }
}
