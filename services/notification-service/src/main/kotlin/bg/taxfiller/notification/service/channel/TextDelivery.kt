package bg.taxfiller.notification.service.channel

import bg.taxfiller.notification.client.ProviderFailureException
import bg.taxfiller.notification.client.RecipientDirectory
import bg.taxfiller.notification.client.SmsSender
import bg.taxfiller.notification.client.TextMessage
import bg.taxfiller.notification.client.ViberSender
import bg.taxfiller.notification.model.Channel
import bg.taxfiller.notification.model.DeliveryOutcome
import bg.taxfiller.notification.model.Notice
import bg.taxfiller.notification.model.TextCostRecorder
import bg.taxfiller.notification.model.TextSegments
import bg.taxfiller.notification.model.TextTemplates
import bg.taxfiller.notification.model.TextUsage
import bg.taxfiller.notification.model.TextUse
import bg.taxfiller.notification.service.LinkBuilder
import bg.taxfiller.notification.service.TextGate
import org.slf4j.LoggerFactory
import java.util.UUID

/** The two text providers (AF21): SMS and Viber, each behind its own interface. */
data class TextProviders(
    val sms: SmsSender,
    val viber: ViberSender,
)

/**
 * Texts a catalogue notice (AF21). The text is always the fixed template `notice` of `catalogue/texts.yaml` ("new
 * message from your accountant" and the link), never the notice's own wording. A number that is not E.164 or that asked
 * to stop is never texted. Viber goes first when the flag `notifications.viber` is on and the person opted in; else, and
 * when Viber refuses the message for good (not a Viber user, blocked), the same text goes by SMS (flag `notifications.sms`).
 * A retryable Viber failure is retried as Viber. The number is used to deliver only: never stored, logged or returned.
 */
class TextDelivery(
    private val directory: RecipientDirectory,
    private val providers: TextProviders,
    private val links: LinkBuilder,
    private val gate: TextGate,
    private val templates: TextTemplates,
    private val costs: TextCostRecorder,
) {
    private val log = LoggerFactory.getLogger(TextDelivery::class.java)

    /** An SMS delivery of the grid. */
    fun sms(
        accountId: UUID,
        notice: Notice,
    ): DeliveryOutcome {
        if (!gate.smsOn()) return DeliveryOutcome.Skipped("sms_off")
        val phone = directory.lookup(accountId).phone ?: return DeliveryOutcome.Skipped(NO_PHONE)
        refusal(phone)?.let { return DeliveryOutcome.Skipped(it) }
        return sendSms(phone, text(notice), notice.firmId)
    }

    /** A Viber delivery of the grid: Viber when ready, SMS as the fallback. */
    fun viber(
        accountId: UUID,
        notice: Notice,
    ): DeliveryOutcome {
        val ready = gate.viberOn() && gate.viberOptedIn(accountId)
        if (!ready && !gate.smsOn()) return DeliveryOutcome.Skipped(if (gate.viberOn()) "viber_not_opted_in" else "viber_off")
        val phone = directory.lookup(accountId).phone ?: return DeliveryOutcome.Skipped(NO_PHONE)
        refusal(phone)?.let { return DeliveryOutcome.Skipped(it) }
        val text = text(notice)
        if (!ready) return sendSms(phone, text, notice.firmId)
        val id =
            try {
                providers.viber.send(TextMessage(phone, text))
            } catch (e: ProviderFailureException) {
                if (e.retryable || !gate.smsOn()) throw e
                return sendSms(phone, text, notice.firmId)
            }
        record(notice.firmId, TextUsage(Channel.VIBER, 1))
        return DeliveryOutcome.Sent(id)
    }

    private fun refusal(phone: String): String? =
        when {
            !E164.matches(phone) -> "invalid_phone"
            gate.stopped(phone) -> "stopped"
            else -> null
        }

    private fun text(notice: Notice): String =
        checkNotNull(templates.render(TextTemplates.NOTICE, TextUse.NOTICE, notice.locale, mapOf("link" to links.web(notice.path)))) {
            "the text template ${TextTemplates.NOTICE} is missing"
        }

    private fun sendSms(
        phone: String,
        text: String,
        firmId: UUID?,
    ): DeliveryOutcome {
        val id = providers.sms.send(TextMessage(phone, text))
        record(firmId, TextUsage(Channel.SMS, TextSegments.of(Channel.SMS, text)))
        return DeliveryOutcome.Sent(id)
    }

    /** The cost entry of a sent text; a failure to write it is logged and never undoes the delivery. */
    private fun record(
        firmId: UUID?,
        usage: TextUsage,
    ) {
        runCatching { costs.record(firmId, usage) }
            .onFailure { log.warn("text cost not recorded channel={} error={}", usage.channel.code, it.javaClass.simpleName) }
    }

    companion object {
        private const val NO_PHONE = "no_phone"

        /** An international phone number: `+`, then 7 to 15 digits, the first not 0. */
        val E164 = Regex("^\\+[1-9][0-9]{6,14}$")
    }
}
