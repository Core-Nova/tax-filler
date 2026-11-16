package bg.taxfiller.notification.event

import bg.taxfiller.messaging.EmailRequested
import bg.taxfiller.messaging.Event
import bg.taxfiller.notification.mapper.EmailRequestMapper
import bg.taxfiller.notification.model.MalformedCommandException
import bg.taxfiller.notification.service.EmailDispatchService
import com.fasterxml.jackson.core.JsonProcessingException
import com.fasterxml.jackson.databind.ObjectMapper
import org.slf4j.LoggerFactory

/** Reads `notify.email.requested` messages and hands them to the dispatch service. No decisions of its own. */
class EmailRequestedListener(
    private val json: ObjectMapper,
    private val mapper: EmailRequestMapper,
    private val service: EmailDispatchService,
) {
    private val log = LoggerFactory.getLogger(EmailRequestedListener::class.java)

    /** A malformed command is dropped (acknowledged); a delivery failure throws so the queue redelivers. */
    fun onEvent(event: Event) {
        val request =
            try {
                mapper.toRequest(parse(event))
            } catch (_: MalformedCommandException) {
                log.warn("dropped a malformed email command deliveries={}", event.deliveries)
                return
            }
        service.handle(request)
    }

    fun onGiveUp(
        event: Event,
        error: Throwable,
    ) {
        val id = runCatching { parse(event).messageId }.getOrNull()
        log.error("gave up on email command error={}", error.javaClass.simpleName)
        if (id != null) service.giveUp(id)
    }

    private fun parse(event: Event): EmailRequested =
        try {
            json.readValue(event.data, EmailRequested::class.java)
        } catch (_: JsonProcessingException) {
            throw MalformedCommandException()
        }
}
