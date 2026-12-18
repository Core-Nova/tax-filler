package bg.taxfiller.conversation.service

import bg.taxfiller.conversation.model.FeatureFlags
import bg.taxfiller.conversation.model.MailKind
import bg.taxfiller.conversation.model.OutgoingMail
import bg.taxfiller.conversation.model.StoredRecord
import bg.taxfiller.conversation.repository.FirmMailStore
import java.time.Clock
import java.util.UUID

/** Dresses an outgoing firm e-mail just before it is handed over (AF14); [NONE] leaves it as it is. */
fun interface OutboundEnvelope {
    /** [mail] is the opened mail record, [base] the e-mail as [MailDelivery] built it. Runs in the firm transaction. */
    fun dress(
        mail: StoredRecord,
        base: OutgoingMail,
    ): OutgoingMail

    companion object {
        val NONE = OutboundEnvelope { _, base -> base }
    }
}

/**
 * With `firm.mail` on and the firm's address set: the mail goes out from the firm address (the verified custom
 * domain's, else ours) under the firm's name; a reply in a thread carries the thread's reply address as `Reply-To`,
 * `In-Reply-To` the newest incoming Message-ID of the thread (else the newest one) and `References` the thread's ids
 * (at most 20); its own Message-ID is recorded for the thread, so the client's answer finds it again. The subject is
 * generic ("Ново съобщение от <firm> / New message from <firm> [<ref>]", no personal data); the author's subject
 * becomes the first line of the text. Flag off or no address: the mail is left as [MailDelivery] built it.
 */
class FirmMailEnvelope(
    private val flags: FeatureFlags,
    private val store: FirmMailStore,
    private val addresses: FirmMailAddresses,
    private val domain: String,
    private val clock: Clock,
) : OutboundEnvelope {
    override fun dress(
        mail: StoredRecord,
        base: OutgoingMail,
    ): OutgoingMail {
        if (!flags.enabled(FeatureFlags.MAIL, mail.firmId.toString(), emptySet())) return base
        val settings = store.settings(mail.firmId) ?: return base
        val now = clock.instant()
        val from = FirmMailSettingsService.fromAddress(settings, "${settings.localPart}@$domain")
        val threadId = uuidIn(mail.data, MailKind.THREAD_ID)
        val ref = (threadId ?: mail.id).toString().take(REF_LENGTH).uppercase()
        val dressed =
            base.copy(
                from = from,
                fromName = settings.displayName,
                subject = genericSubject(settings.displayName, ref),
                body = base.subject + "\n\n" + base.body,
            )
        if (threadId == null) return dressed
        val earlier = store.headers(mail.firmId, threadId, MAX_REFERENCES)
        store.addHeader(mail.firmId, base.messageId, threadId, OUT, now)
        return dressed.copy(
            replyTo = addresses.replyAddress(settings, threadId, now),
            inReplyTo = earlier.lastOrNull { it.second == IN }?.first ?: earlier.lastOrNull()?.first,
            references = earlier.map { it.first },
        )
    }

    companion object {
        private const val REF_LENGTH = 8
        private const val MAX_REFERENCES = 20
        const val IN = "in"
        const val OUT = "out"

        /** The subject of every firm e-mail with `firm.mail` on: the firm's name and a thread reference, nothing of the client. */
        fun genericSubject(
            firmName: String,
            ref: String,
        ): String = "Ново съобщение от $firmName / New message from $firmName [$ref]"

        /** For tests: the reference a thread's subject carries. */
        fun refOf(id: UUID): String = id.toString().take(REF_LENGTH).uppercase()
    }
}
