package bg.taxfiller.notification.service

import bg.taxfiller.messaging.TransactionRunner
import bg.taxfiller.notification.client.ProviderFailureException
import bg.taxfiller.notification.client.RecipientDirectory
import bg.taxfiller.notification.client.RecipientDirectoryUnavailableException
import bg.taxfiller.notification.client.SmsSender
import bg.taxfiller.notification.client.TextMessage
import bg.taxfiller.notification.mapper.TextMessageMapper
import bg.taxfiller.notification.model.Channel
import bg.taxfiller.notification.model.EmailEventSignature
import bg.taxfiller.notification.model.EmailEventTooLargeException
import bg.taxfiller.notification.model.InvalidEmailEventException
import bg.taxfiller.notification.model.InvalidEmailEventSignatureException
import bg.taxfiller.notification.model.PhoneHasher
import bg.taxfiller.notification.model.TextCommand
import bg.taxfiller.notification.model.TextCostRecorder
import bg.taxfiller.notification.model.TextEvent
import bg.taxfiller.notification.model.TextSegments
import bg.taxfiller.notification.model.TextSettings
import bg.taxfiller.notification.model.TextTemplates
import bg.taxfiller.notification.model.TextUsage
import bg.taxfiller.notification.model.TextUse
import bg.taxfiller.notification.repository.TextPreferenceRepository
import bg.taxfiller.notification.repository.TextStopRepository
import bg.taxfiller.notification.service.channel.TextDelivery
import bg.taxfiller.web.ConflictException
import bg.taxfiller.web.ProblemException
import org.slf4j.LoggerFactory
import org.springframework.http.HttpStatus
import java.time.Clock
import java.time.Duration
import java.time.OffsetDateTime
import java.time.format.DateTimeParseException
import java.util.UUID

/**
 * Sends the texts other services ask for with `notify.sms.requested` (AF21; today identity-service's phone verification
 * code, template `verify_phone`): only a `command` template of the text catalogue, with exactly its params (`code`: 6 to
 * 8 digits), to an E.164 number, by SMS, while `notifications.sms` is on. The code is the person's own request at that
 * moment, so like security e-mail after a complaint it is sent to a number that asked to stop notices. A refused command
 * is logged with a code and dropped; a retryable provider failure throws so the queue redelivers. Never logs the number,
 * the code or the text.
 */
class TextCommandService(
    private val templates: TextTemplates,
    private val sms: SmsSender,
    private val gate: TextGate,
    private val costs: TextCostRecorder,
) {
    private val log = LoggerFactory.getLogger(TextCommandService::class.java)

    fun handle(command: TextCommand) {
        if (!gate.smsOn()) return skip(command, "sms_off")
        if (!TextDelivery.E164.matches(command.phone)) return skip(command, "invalid_phone")
        if (command.params.any { (key, value) -> key == CODE && !CODE_VALUE.matches(value) }) return skip(command, "invalid_param")
        val text =
            templates.render(command.template, TextUse.COMMAND, command.locale, command.params)
                ?: return skip(command, "unknown_template")
        val providerId =
            try {
                sms.send(TextMessage(command.phone, text))
            } catch (e: ProviderFailureException) {
                if (e.retryable) throw e
                return skip(command, e.code)
            }
        costs.record(null, TextUsage(Channel.SMS, TextSegments.of(Channel.SMS, text)))
        log.info("text command sent messageId={} template={} providerId={}", command.messageId, command.template, providerId)
    }

    private fun skip(
        command: TextCommand,
        code: String,
    ) {
        log.warn("text command not sent messageId={} code={}", command.messageId, code)
    }

    private companion object {
        const val CODE = "code"
        val CODE_VALUE = Regex("^[0-9]{6,8}$")
    }
}

/** What the text webhook needs besides storage: the signature check, the reader of the body and the number hash. */
class TextEventPorts(
    val signature: EmailEventSignature,
    val mapper: TextMessageMapper,
    val hasher: PhoneHasher,
)

/**
 * The provider-neutral webhook for inbound texts (AF21): a relay in front of the chosen vendor posts `{eventId, type,
 * phone}`; `type` `stop` (the STOP keyword or the vendor's unsubscribe) puts the number's keyed hash on the stop list,
 * any other type is acknowledged and ignored. Checked in this order, as the e-mail events (U12): size (413), signature
 * over `X-Timestamp`, a dot and the exact body, time within the allowed skew (401 `invalid_signature`; also every call
 * while no secret is configured), hash key (503 `text_events_unavailable`), body (400 `invalid_event`). An event id seen
 * before does nothing (replay). The number is never stored or logged.
 */
class TextEventService(
    private val ports: TextEventPorts,
    private val stops: TextStopRepository,
    private val tx: TransactionRunner,
    private val clock: Clock,
    private val settings: EmailEventSettings,
) {
    private val log = LoggerFactory.getLogger(TextEventService::class.java)

    fun receive(
        timestamp: String?,
        signature: String?,
        body: ByteArray,
    ) {
        if (body.size > settings.maxBytes) throw EmailEventTooLargeException()
        verify(timestamp?.trim().orEmpty(), signature, body)
        if (!ports.hasher.available) throw ProblemException(HttpStatus.SERVICE_UNAVAILABLE, "text_events_unavailable", "Not available")
        val event = ports.mapper.event(body) ?: throw InvalidEmailEventException()
        tx.inTransaction { record(event) }
    }

    private fun verify(
        timestamp: String,
        signature: String?,
        body: ByteArray,
    ) {
        val sent =
            try {
                OffsetDateTime.parse(timestamp).toInstant()
            } catch (_: DateTimeParseException) {
                throw InvalidEmailEventSignatureException()
            }
        if (!ports.signature.valid(timestamp, body, signature)) throw InvalidEmailEventSignatureException()
        if (Duration.between(sent, clock.instant()).abs() > settings.maxSkew) throw InvalidEmailEventSignatureException()
    }

    private fun record(event: TextEvent) {
        val now = clock.instant()
        if (!stops.markEventSeen(event.eventId, now, now.minus(KEEP_EVENTS))) {
            log.info("text event repeated type={}", event.type)
            return
        }
        if (event.type != TextEvent.STOP) return
        stops.stop(ports.hasher.hash(event.phone), SOURCE, now)
        log.info("text number stopped source={}", SOURCE)
    }

    private companion object {
        const val SOURCE = "keyword"
        val KEEP_EVENTS: Duration = Duration.ofDays(30)
    }
}

/**
 * A person's own text settings (AF21): the explicit Viber opt-in (off unless switched on) and "stop texts", which puts
 * their verified number on the same stop list as the STOP keyword; switching it back is the only way to opt in again.
 * The number comes from identity-service and is never stored, logged or returned.
 */
class TextPreferenceService(
    private val preferences: TextPreferenceRepository,
    private val stops: TextStopRepository,
    private val hasher: PhoneHasher,
    private val directory: RecipientDirectory,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(TextPreferenceService::class.java)

    fun view(accountId: UUID): TextSettings {
        val phone = phoneOf(accountId)
        val stopped = phone != null && hasher.available && stops.isStopped(hasher.hash(phone))
        return TextSettings(preferences.viberOptIn(accountId), stopped, phone != null)
    }

    /** Changes what is given; 409 `no_phone` to stop or resume without a verified number, 503 without a hash key. */
    fun update(
        accountId: UUID,
        viberOptIn: Boolean?,
        stopped: Boolean?,
    ): TextSettings {
        val now = clock.instant()
        viberOptIn?.let { preferences.setViberOptIn(accountId, it, now) }
        if (stopped != null) {
            val phone = phoneOf(accountId) ?: throw ConflictException("no_phone", "The account has no verified number")
            if (!hasher.available) throw ProblemException(HttpStatus.SERVICE_UNAVAILABLE, "text_settings_unavailable", "Not available")
            val hash = hasher.hash(phone)
            if (stopped) stops.stop(hash, "settings", now) else stops.resume(hash)
        }
        log.info("text settings changed account={} viber={} stop={}", accountId, viberOptIn, stopped)
        return view(accountId)
    }

    private fun phoneOf(accountId: UUID): String? =
        try {
            directory.lookup(accountId).phone
        } catch (_: RecipientDirectoryUnavailableException) {
            throw ProblemException(HttpStatus.SERVICE_UNAVAILABLE, "address_unavailable", "The number could not be looked up")
        }
}
