package bg.taxfiller.conversation.model

import java.time.Instant
import java.util.UUID

/** What happened to a sent firm e-mail: the provider's three reports, and a client's answer found by inbound threading. */
enum class MailSignal(
    val wire: String?,
) {
    DELIVERED("delivered"),
    BOUNCED("bounced"),
    OPENED("opened"),

    /** Not a provider event: an inbound message was threaded onto the sent mail. */
    REPLIED(null),
    ;

    companion object {
        /** The provider event types of the neutral payload (`replied` is not one). */
        fun ofWire(value: String): MailSignal? = entries.firstOrNull { it.wire != null && it.wire == value }
    }
}

/**
 * The coarse class of a bounce, all that is kept of it (a provider's diagnostic text can quote addresses or content, so
 * it is never stored): `hard` the address does not take mail, `soft` a passing failure, `blocked` refused by policy.
 */
enum class BounceClass(
    val code: String,
) {
    HARD("hard"),
    SOFT("soft"),
    BLOCKED("blocked"),
    ;

    companion object {
        fun ofCode(value: String): BounceClass? = entries.firstOrNull { it.code == value }
    }
}

/**
 * One provider delivery event in our own provider-neutral shape (contract `DeliveryEvent`): the provider's event id
 * (idempotency), the message id the mail sender gave at send time, the type, when it happened and, for a bounce, its
 * class. Nothing personal.
 */
data class DeliveryReport(
    val eventId: String,
    val providerMessageId: String,
    val signal: MailSignal,
    val occurredAt: Instant,
    val bounceClass: BounceClass? = null,
)

/**
 * Reads a provider's delivery webhook body (already verified as the provider's) into [DeliveryReport]s; 400
 * `validation_failed` naming the field when it is not one. The neutral payload is ours (`DeliveryEventParser`); a real
 * vendor's format is another implementation of this interface.
 */
fun interface DeliveryReportReader {
    fun read(body: ByteArray): List<DeliveryReport>
}

/** Where a provider message id leads: the firm and the sent mail. */
data class OutboundRoute(
    val firmId: UUID,
    val mailId: UUID,
)

/** What a signal does to a sent mail: a move of its state machine, a time stamp only, or nothing. */
sealed interface DeliveryOutcome {
    /** Move the mail by its action [action] (to [to]), stamping [field] with the event time. */
    data class Move(
        val action: String,
        val to: String,
        val field: String?,
    ) : DeliveryOutcome

    /** Keep the status, stamp [field] with the event time. */
    data class Stamp(
        val field: String,
    ) : DeliveryOutcome

    data object Ignore : DeliveryOutcome
}

/**
 * The one place the order of delivery signals is decided, so events arriving late or twice never undo a later state:
 *
 * - `delivered` never moves a mail; it stamps `deliveredAt` once on a mail still `sent`, `opened` or `replied`, and is
 *   ignored on a `bounced` one (a late "delivered" never overwrites "bounced" or "opened").
 * - `opened`, `bounced` and `replied` move the mail only by the moves of [MailKind]'s state machine (`open`, `bounce`,
 *   `reply`): sent → opened, sent/opened → bounced, sent/opened → replied. Anything else is ignored, so `replied` and
 *   `bounced` are final for these signals (the first of the two wins) and a late `opened` changes neither.
 * - Nothing applies to a mail that has not left (`draft`, `scheduled`).
 *
 * A bounce that arrives after `resend` moved the mail back to `sent` bounces it again: SMTP gives a resent mail the same
 * Message-ID, so the two sends cannot be told apart (the firm sees it and may resend; nothing is resent by itself).
 */
object DeliveryPrecedence {
    const val DELIVERED_AT = "deliveredAt"
    const val OPENED_AT = "openedAt"
    const val BOUNCED_AT = "bouncedAt"
    const val BOUNCE_CLASS = "bounceClass"

    /** The server-kept delivery fields of a mail; `resend` clears them. */
    val FIELDS = setOf(DELIVERED_AT, OPENED_AT, BOUNCED_AT, BOUNCE_CLASS)

    private val ACTIONS =
        mapOf(
            MailSignal.OPENED to ("open" to OPENED_AT),
            MailSignal.BOUNCED to ("bounce" to BOUNCED_AT),
            MailSignal.REPLIED to ("reply" to null),
        )

    /** What [signal] does to a mail in [status]; [delivered] says whether it already carries `deliveredAt`. */
    fun outcome(
        status: String,
        signal: MailSignal,
        delivered: Boolean,
    ): DeliveryOutcome {
        if (status !in MailKind.SENT_STATUSES) return DeliveryOutcome.Ignore
        if (signal == MailSignal.DELIVERED) {
            return if (status == MailKind.BOUNCED || delivered) DeliveryOutcome.Ignore else DeliveryOutcome.Stamp(DELIVERED_AT)
        }
        val (action, field) = ACTIONS.getValue(signal)
        val to = MailKind.machine.targetOf(status, action) ?: return DeliveryOutcome.Ignore
        return DeliveryOutcome.Move(action, to, field)
    }
}
