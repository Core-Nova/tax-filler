package bg.taxfiller.notification.service

import bg.taxfiller.notification.client.DeliveryEventPublisher
import bg.taxfiller.notification.client.EmailSender
import bg.taxfiller.notification.entity.MessageLogEntity
import bg.taxfiller.notification.model.EmailDeliveryException
import bg.taxfiller.notification.model.EmailRequest
import bg.taxfiller.notification.model.MessageBusyException
import bg.taxfiller.notification.model.MessageStatus
import bg.taxfiller.notification.model.OutgoingEmail
import bg.taxfiller.notification.model.RefusedException
import bg.taxfiller.notification.model.SendDecision
import bg.taxfiller.notification.repository.MessageLogRepository
import bg.taxfiller.notification.repository.Outcome
import org.slf4j.LoggerFactory
import java.time.Clock
import java.time.Duration
import java.time.Instant

/** What the dispatch service hands a finished email to: the provider, the usage events and the send policy. */
class DispatchEffects(
    val sender: EmailSender,
    val events: DeliveryEventPublisher,
    val policy: EmailSendPolicy,
)

/**
 * Decides what happens to one email request: refuse it for good, skip it because it was already
 * handled, withhold it (suppressed address, unsubscribed category) or render and send it. Idempotent by message id,
 * so a redelivery never sends twice.
 */
class EmailDispatchService(
    private val composer: EmailComposer,
    private val messageLog: MessageLogRepository,
    private val clock: Clock,
    effects: DispatchEffects,
) {
    private val sender = effects.sender
    private val events = effects.events
    private val policy = effects.policy

    private val log = LoggerFactory.getLogger(EmailDispatchService::class.java)

    /** Returns normally when the message is sent, was handled before, or was refused; throws when it should be retried. */
    fun handle(request: EmailRequest) {
        val now = clock.instant()
        messageLog.insertIfAbsent(newEntry(request, now))
        if (messageLog.statusOf(request.messageId)?.isFinal == true) {
            log.info("message already handled id={}", request.messageId)
            return
        }
        if (!messageLog.claim(request.messageId, now, now.plus(LEASE))) {
            log.info("message is being sent by another delivery id={}", request.messageId)
            throw MessageBusyException()
        }
        try {
            process(request)
        } catch (e: RuntimeException) {
            messageLog.release(request.messageId)
            throw e
        }
    }

    private fun process(request: EmailRequest) {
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
        when (val decision = policy.decide(request.userId, email)) {
            is SendDecision.Send -> deliver(request.messageId, email.copy(headers = decision.headers), request.template)
            is SendDecision.Withhold -> withhold(request.messageId, decision)
        }
    }

    /** Called when the queue gives up on a message after its last delivery. */
    fun giveUp(messageId: String) {
        val before = messageLog.find(messageId)
        // a message that already ended (sent, refused) keeps its result
        if (before != null && MessageStatus.fromCode(before.status).isFinal) return
        messageLog.finish(messageId, MessageStatus.DEAD, Outcome(failure = "gave_up"), clock.instant())
        log.error("message given up id={}", messageId)
        if (before != null) events.failed(before.template)
    }

    /** The address is suppressed or the account unsubscribed: nothing is sent, the log says why (a code, no address). */
    private fun withhold(
        messageId: String,
        decision: SendDecision.Withhold,
    ) {
        messageLog.finish(messageId, decision.status, Outcome(failure = decision.code), clock.instant())
        log.info("message withheld id={} status={} reason={}", messageId, decision.status.code, decision.code)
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
        /** How long a delivery may hold a message before another one may take it over (a replica that died mid-send). */
        val LEASE: Duration = Duration.ofSeconds(60)
        const val MAX_LOGGED = 64
        const val MAX_LOCALE = 8
    }
}
