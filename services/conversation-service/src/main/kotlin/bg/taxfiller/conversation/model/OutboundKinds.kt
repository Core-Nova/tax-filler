package bg.taxfiller.conversation.model

import bg.taxfiller.records.ActionKind
import bg.taxfiller.records.LockReason
import bg.taxfiller.records.RecordAction
import bg.taxfiller.records.RecordLock
import bg.taxfiller.records.StateMachine
import bg.taxfiller.records.Tone
import bg.taxfiller.records.Transition
import java.time.Instant

/**
 * Firm e-mail to a client (demo `LIFE.mail`, contract statuses): a `draft` is sent by the `send` command (its own route,
 * not `/transitions`) at once (`sent`) or at a time (`scheduled`, sent by the schedule sweep or by `send` again). Once
 * sent it is locked (`mail_sent`: no edit, no delete) but still moves the way the provider reports it: `sent` → `opened`
 * → `replied`, and `bounced`, from which `resend` sends it again (AX08: driven by the provider's delivery events and by
 * inbound replies, [DeliveryPrecedence]; members can still move it). Recipients, subject and body are personal data and
 * stay sealed; `subjectIndex` (a keyed index of the whole subject) is what `q` matches.
 *
 * `send_check` (AX08) is the committed claim before the hand-over to the mail provider: the mail is being handed over
 * or was, and the outcome is not recorded. The service never sends it again by itself. A refusal before acceptance moves
 * it back (`release_draft`, `release_scheduled`), the finish moves it to `sent` (`sent`); when neither happened (a crash,
 * a failed commit) it stays here until a member decides: `confirm_sent` (it did go out) or `confirm_not_sent` (it did not,
 * back to `draft` to send again). It is locked (`mail_sent`) like a sent mail: no edit, no delete.
 */
object MailKind : RecordKind {
    const val DRAFT = "draft"
    const val SCHEDULED = "scheduled"
    const val SEND_CHECK = "send_check"
    const val SENT = "sent"
    const val OPENED = "opened"
    const val REPLIED = "replied"
    const val BOUNCED = "bounced"

    const val SEND = "send"
    const val RESEND = "resend"
    const val CONFIRM_SENT = "confirm_sent"
    const val CONFIRM_NOT_SENT = "confirm_not_sent"

    const val TO = "to"
    const val CC = "cc"
    const val SUBJECT = "subject"
    const val SUBJECT_INDEX = "subjectIndex"
    const val BODY = "body"
    const val MAILBOX_ID = "mailboxId"
    const val TEMPLATE_ID = "templateId"
    const val THREAD_ID = "threadId"
    const val ENTITY_ID = "entityId"
    const val AUTHOR_ID = "authorId"
    const val SEND_AT = "sendAt"
    const val SENT_AT = "sentAt"
    const val ATTACHMENTS = "attachments"

    /** The statuses of a mail that left the firm: locked with `mail_sent`. */
    val SENT_STATUSES = setOf(SENT, OPENED, REPLIED, BOUNCED)

    /** The statuses locked with `mail_sent`: those of a mail that left, and `send_check` (it may have left). */
    val LOCKED_STATUSES = SENT_STATUSES + SEND_CHECK

    override val type = "mail"
    override val table = RecordTables.MAIL
    override val initialStatus = DRAFT
    override val writePermission = ConversationPermissions.MAIL_SEND
    override val readOnlyFields = setOf(AUTHOR_ID, SEND_AT, SENT_AT) + DeliveryPrecedence.FIELDS
    override val sealedFields = setOf(TO, CC, SUBJECT, BODY)
    override val indexFields = setOf(SUBJECT_INDEX)
    override val movesWhenLocked = true

    private val tones =
        mapOf(
            DRAFT to Tone.NEUTRAL,
            SCHEDULED to Tone.INFO,
            SEND_CHECK to Tone.WARNING,
            SENT to Tone.INFO,
            OPENED to Tone.INFO,
            REPLIED to Tone.SUCCESS,
            BOUNCED to Tone.DANGER,
        )

    override val machine =
        StateMachine<TransitionContext>(
            type,
            tones,
            listOf(
                Transition("open", setOf(SENT), OPENED, ConversationPermissions.MAIL_SEND),
                Transition("reply", setOf(SENT, OPENED), REPLIED, ConversationPermissions.MAIL_SEND),
                Transition("bounce", setOf(SENT, OPENED), BOUNCED, ConversationPermissions.MAIL_SEND),
                Transition(RESEND, setOf(BOUNCED), SENT, ConversationPermissions.MAIL_SEND),
                Transition(CONFIRM_SENT, setOf(SEND_CHECK), SENT, ConversationPermissions.MAIL_SEND),
                Transition(CONFIRM_NOT_SENT, setOf(SEND_CHECK), DRAFT, ConversationPermissions.MAIL_SEND),
            ),
        )

    /**
     * The `send` command's moves (its own route): now, or at a time; the schedule sweep sends what is due, or puts a mail
     * that fails its checks back to a draft.
     */
    val sending =
        StateMachine<Unit>(
            type,
            tones,
            listOf(
                Transition(SEND, setOf(DRAFT, SCHEDULED), SENT, ConversationPermissions.MAIL_SEND, listOf(SEND_AT)),
                Transition("schedule", setOf(DRAFT, SCHEDULED), SCHEDULED, ConversationPermissions.MAIL_SEND, listOf(SEND_AT)),
                Transition("send_due", setOf(SCHEDULED), SENT, ConversationPermissions.MAIL_SEND, automatic = SCHEDULE_SWEEP),
                Transition("unsent", setOf(SCHEDULED), DRAFT, ConversationPermissions.MAIL_SEND, automatic = SCHEDULE_SWEEP),
                Transition("claim", setOf(DRAFT, SCHEDULED), SEND_CHECK, ConversationPermissions.MAIL_SEND, automatic = SEND_CLAIM),
                Transition("sent", setOf(SEND_CHECK), SENT, ConversationPermissions.MAIL_SEND, automatic = SEND_CLAIM),
                Transition("release_draft", setOf(SEND_CHECK), DRAFT, ConversationPermissions.MAIL_SEND, automatic = SEND_CLAIM),
                Transition("release_scheduled", setOf(SEND_CHECK), SCHEDULED, ConversationPermissions.MAIL_SEND, automatic = SEND_CLAIM),
            ),
            isSystem = { true },
        )

    override val otherMoves get() = listOf(sending)

    private const val SCHEDULE_SWEEP = "schedule sweep"
    private const val SEND_CLAIM = "send claim"

    override fun ownLock(record: StoredRecord): RecordLock? =
        if (record.status in LOCKED_STATUSES) RecordLock(LockReason.MAIL_SENT, sentAt(record)) else null

    /** `send` while the mail has not left (a draft, or a scheduled mail sent now or at another time). */
    override fun commands(record: StoredRecord): List<RecordAction> =
        if (record.status == DRAFT || record.status == SCHEDULED) {
            listOf(RecordAction(SEND, ActionKind.COMMAND, input = listOf(SEND_AT)))
        } else {
            emptyList()
        }

    private fun sentAt(record: StoredRecord) =
        record.data
            .path(SENT_AT)
            .asText("")
            .takeIf { it.isNotEmpty() }
            ?.let { runCatching { Instant.parse(it) }.getOrNull() }
}

/**
 * Message template or snippet (demo `LIFE.tpl`, contract statuses): `draft` → `live` (`publish`), `live` ⇄ `archived`
 * (`archive`, `restore`). Every member reads them (`firm.read`); only `firm.manage` changes them. A published one is
 * archived, not deleted (409 `delete_not_allowed`, `published`). Templates hold placeholders (`{{client}}`), never client
 * data, so they are not sealed; `q` matches the name.
 */
object TemplateKind : RecordKind {
    const val DRAFT = "draft"
    const val LIVE = "live"
    const val ARCHIVED = "archived"

    const val KIND = "kind"
    const val NAME = "name"
    const val SUBJECT = "subject"
    const val BODY = "body"
    const val VARIABLES = "variables"
    const val TEMPLATE = "template"
    const val SNIPPET = "snippet"

    override val type = "template"
    override val table = RecordTables.TEMPLATE
    override val initialStatus = DRAFT
    override val writePermission = ConversationPermissions.FIRM_MANAGE
    override val readOnlyFields = setOf(VARIABLES)

    override val machine =
        StateMachine<TransitionContext>(
            type,
            mapOf(DRAFT to Tone.NEUTRAL, LIVE to Tone.SUCCESS, ARCHIVED to Tone.NEUTRAL),
            listOf(
                Transition("publish", setOf(DRAFT), LIVE, ConversationPermissions.FIRM_MANAGE),
                Transition("archive", setOf(LIVE), ARCHIVED, ConversationPermissions.FIRM_MANAGE),
                Transition("restore", setOf(ARCHIVED), LIVE, ConversationPermissions.FIRM_MANAGE),
            ),
        )
}
