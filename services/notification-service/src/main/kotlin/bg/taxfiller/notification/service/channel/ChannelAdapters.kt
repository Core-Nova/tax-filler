package bg.taxfiller.notification.service.channel

import bg.taxfiller.notification.client.EmailSender
import bg.taxfiller.notification.client.PushMessage
import bg.taxfiller.notification.client.PushSender
import bg.taxfiller.notification.client.RecipientDirectory
import bg.taxfiller.notification.client.SmsSender
import bg.taxfiller.notification.client.TextMessage
import bg.taxfiller.notification.client.ViberSender
import bg.taxfiller.notification.model.Channel
import bg.taxfiller.notification.model.DeliveryOutcome
import bg.taxfiller.notification.model.EmailCategory
import bg.taxfiller.notification.model.EmailTemplate
import bg.taxfiller.notification.model.FeatureFlags
import bg.taxfiller.notification.model.Notice
import bg.taxfiller.notification.model.OutgoingEmail
import bg.taxfiller.notification.model.ParamKind
import bg.taxfiller.notification.model.ParamSpec
import bg.taxfiller.notification.model.SealedToken
import bg.taxfiller.notification.model.SuppressionGate
import bg.taxfiller.notification.model.TemplateBody
import bg.taxfiller.notification.model.TokenCipher
import bg.taxfiller.notification.repository.DeviceTokenRepository
import bg.taxfiller.notification.repository.PushTicketRepository
import bg.taxfiller.notification.service.LinkBuilder
import bg.taxfiller.notification.service.TemplateRenderer
import java.time.Clock
import java.util.UUID

/**
 * Delivers one rendered notice to one account on one channel. A new channel is a new adapter in the list wired in
 * config. Implementations return [DeliveryOutcome.Skipped] when there is nowhere to deliver and throw or return
 * [DeliveryOutcome.Failed] on a provider failure; none logs an address, a phone number, a token or the text.
 */
interface ChannelAdapter {
    val channel: Channel

    fun deliver(
        accountId: UUID,
        notice: Notice,
    ): DeliveryOutcome
}

/** In-app: the delivery record itself is the inbox item; the text is rebuilt from the catalogue when it is read. */
class InAppChannel : ChannelAdapter {
    override val channel = Channel.IN_APP

    override fun deliver(
        accountId: UUID,
        notice: Notice,
    ): DeliveryOutcome = DeliveryOutcome.Sent(null)
}

/** E-mail through the shared [EmailSender], in the shared layout with one button into the web app; not to a suppressed address (U12). */
class EmailChannel(
    private val directory: RecipientDirectory,
    private val sender: EmailSender,
    private val renderer: TemplateRenderer,
    private val links: LinkBuilder,
    private val suppression: SuppressionGate,
) : ChannelAdapter {
    override val channel = Channel.EMAIL

    override fun deliver(
        accountId: UUID,
        notice: Notice,
    ): DeliveryOutcome {
        val address = directory.lookup(accountId).email ?: return DeliveryOutcome.Skipped("no_address")
        if (suppression.reasonFor(address)?.blocks(EmailCategory.TRANSACTIONAL) == true) return DeliveryOutcome.Skipped(SUPPRESSED)
        val rendered = renderer.render(templateOf(notice), notice.locale, mapOf(LINK to links.web(notice.path)))
        return DeliveryOutcome.Sent(sender.send(OutgoingEmail(address, rendered.subject, rendered.html, rendered.text)))
    }

    /** The notice as a one-off template: its fixed text, escaped, and the button; the link is the only parameter. */
    private fun templateOf(notice: Notice): EmailTemplate {
        val html = "<p>${escape(notice.body)}</p>\n<p><a class=\"btn\" href=\"{{$LINK}}\">${escape(notice.button)}</a></p>"
        val text = "${notice.body}\n\n${notice.button}: {{$LINK}}"
        return EmailTemplate(
            notice.eventKey,
            mapOf(notice.locale to notice.title),
            mapOf(LINK to ParamSpec(LINK, ParamKind.LINK, "")),
            mapOf(notice.locale to TemplateBody(html, text)),
        )
    }

    private fun escape(value: String): String =
        value
            .replace("&", "&amp;")
            .replace("<", "&lt;")
            .replace(">", "&gt;")
            .replace("\"", "&quot;")

    private companion object {
        const val LINK = "link"
        const val SUPPRESSED = "suppressed"
    }
}

/** Push to every registered device of the account; devices the provider reports gone are removed. */
class PushChannel(
    private val devices: DeviceTokenRepository,
    private val cipher: TokenCipher,
    private val sender: PushSender,
    private val links: LinkBuilder,
    private val tickets: PushTicketRepository,
    private val flags: FeatureFlags,
    private val clock: Clock,
) : ChannelAdapter {
    override val channel = Channel.PUSH

    override fun deliver(
        accountId: UUID,
        notice: Notice,
    ): DeliveryOutcome {
        if (!flags.enabled(FeatureFlags.PUSH, null)) return DeliveryOutcome.Skipped("push_off")
        val rows = devices.forAccount(accountId)
        if (rows.isEmpty()) return DeliveryOutcome.Skipped("no_device")
        val byToken = rows.associateBy { cipher.open(SealedToken(it.keyId, it.tokenSealed), it.id.toString()) }
        val data = mapOf("key" to notice.eventKey, "url" to links.deepLink(notice.path))
        val result = sender.send(PushMessage(byToken.keys.toList(), notice.title, notice.body, data))
        devices.deleteAll(result.rejectedTokens.mapNotNull { byToken[it]?.id })
        result.tickets.forEach { (token, ticket) -> byToken[token]?.let { tickets.add(ticket, it.id, clock.instant()) } }
        return when {
            result.accepted -> DeliveryOutcome.Sent(result.ticketId)
            result.rejectedTokens.size == byToken.size -> DeliveryOutcome.Skipped("no_device")
            else -> DeliveryOutcome.Failed("push_not_accepted")
        }
    }
}

/** SMS: the title and a link, kept short. Behind the flag `notifications.sms`; a number that is not E.164 is skipped, never sent. */
class SmsChannel(
    private val directory: RecipientDirectory,
    private val sender: SmsSender,
    private val links: LinkBuilder,
    private val flags: FeatureFlags,
) : ChannelAdapter {
    override val channel = Channel.SMS

    override fun deliver(
        accountId: UUID,
        notice: Notice,
    ): DeliveryOutcome {
        if (!flags.enabled(FeatureFlags.SMS, null)) return DeliveryOutcome.Skipped("sms_off")
        val phone = directory.lookup(accountId).phone ?: return DeliveryOutcome.Skipped("no_phone")
        if (!E164.matches(phone)) return DeliveryOutcome.Skipped("invalid_phone")
        return DeliveryOutcome.Sent(sender.send(TextMessage(phone, "${notice.title}: ${links.web(notice.path)}")))
    }
}

/** Viber: title, body and a link. Behind the flag `notifications.viber`. */
class ViberChannel(
    private val directory: RecipientDirectory,
    private val sender: ViberSender,
    private val links: LinkBuilder,
    private val flags: FeatureFlags,
) : ChannelAdapter {
    override val channel = Channel.VIBER

    override fun deliver(
        accountId: UUID,
        notice: Notice,
    ): DeliveryOutcome {
        if (!flags.enabled(FeatureFlags.VIBER, null)) return DeliveryOutcome.Skipped("viber_off")
        val phone = directory.lookup(accountId).phone ?: return DeliveryOutcome.Skipped("no_phone")
        if (!E164.matches(phone)) return DeliveryOutcome.Skipped("invalid_phone")
        return DeliveryOutcome.Sent(sender.send(TextMessage(phone, "${notice.title}\n${notice.body}\n${links.web(notice.path)}")))
    }
}

/** An international phone number: `+`, then 7 to 15 digits, the first not 0. */
private val E164 = Regex("^\\+[1-9][0-9]{6,14}$")
