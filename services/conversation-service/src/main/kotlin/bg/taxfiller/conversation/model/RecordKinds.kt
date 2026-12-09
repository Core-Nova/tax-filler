package bg.taxfiller.conversation.model

import bg.taxfiller.records.ActionKind
import bg.taxfiller.records.RecordAction
import bg.taxfiller.records.RecordLock
import bg.taxfiller.records.StateMachine
import bg.taxfiller.records.Tone
import bg.taxfiller.records.Transition
import java.util.UUID

/**
 * One conversation record type: where it is stored, its state machine, who may change it. A new type (slices B and C:
 * threads, messages, mail, templates) is a new implementation registered in [RecordKinds], never a new branch in the
 * services.
 */
interface RecordKind {
    /** The record `type` on the wire, in history lines and in `@Requires` (`mailbox`, `triage_item`). */
    val type: String

    /** Its table (one of [RecordTables.ALL]). */
    val table: String

    val machine: StateMachine<TransitionContext>
    val initialStatus: String

    /** Catalogue key needed to create, edit and delete it. */
    val writePermission: String

    /** Fields the server fills; ignored when a client sends them. */
    val readOnlyFields: Set<String> get() = emptySet()

    /** Whether the record has the shared edit and delete (`PATCH`, `DELETE`); triage items change by command only. */
    val editable: Boolean get() = true

    /**
     * Personal fields of `data` (subjects, addresses, bodies): stored sealed with the body key in `sealed_content`,
     * never in the `data` column, and put back into `data` only for the response.
     */
    val sealedFields: Set<String> get() = emptySet()

    /** The client group [record] belongs to, as the decision function sees it, or null when it has none (yet). */
    fun clientOf(record: StoredRecord): UUID? = record.clientId

    /** Why the record itself no longer changes (its own status), or null. */
    fun ownLock(record: StoredRecord): RecordLock? = null

    /** The type's own buttons besides its moves (commands such as `file`), for a caller holding the write permission. */
    fun commands(record: StoredRecord): List<RecordAction> = emptyList()

    /** Whether the moves are offered as commands (their own routes, `POST /{id}/assign`) rather than `/transitions`. */
    val movesAreCommands: Boolean get() = false
}

/** The tables of the record types; repositories accept no other names. */
object RecordTables {
    const val MAILBOX = "mailbox"
    const val TRIAGE_ITEM = "triage_item"
    const val THREAD = "thread"
    const val MESSAGE = "message"
    val ALL = setOf(MAILBOX, TRIAGE_ITEM, THREAD, MESSAGE)
}

/** Catalogue keys used here (contracts/permissions/catalogue.yaml). */
object ConversationPermissions {
    const val FIRM_MANAGE = "firm.manage"
    const val MAIL_READ = "mail.read"
    const val TRIAGE_MANAGE = "triage.manage"
    const val CLIENT_RESTRICTED_READ = "client.restricted.read"
}

/**
 * Mailbox (demo `LIFE.mbox`): setup → testing (`test`, the firm sends the test e-mail to the inbound address) → live
 * (automatic, the first inbound message) ⇄ paused. A paused mailbox takes no mail into Triage.
 */
object MailboxKind : RecordKind {
    const val SETUP = "setup"
    const val TESTING = "testing"
    const val LIVE = "live"
    const val PAUSED = "paused"

    const val ADDRESS = "address"
    const val KIND = "kind"
    const val OWNER_ID = "ownerId"
    const val INBOUND_ADDRESS = "inboundAddress"
    const val LAST_RECEIVED_AT = "lastReceivedAt"

    override val type = "mailbox"
    override val table = RecordTables.MAILBOX
    override val initialStatus = SETUP
    override val writePermission = ConversationPermissions.FIRM_MANAGE
    override val readOnlyFields = setOf(INBOUND_ADDRESS, LAST_RECEIVED_AT)

    override val machine =
        StateMachine<TransitionContext>(
            type,
            mapOf(SETUP to Tone.WARNING, TESTING to Tone.INFO, LIVE to Tone.SUCCESS, PAUSED to Tone.NEUTRAL),
            listOf(
                Transition("test", setOf(SETUP), TESTING, ConversationPermissions.FIRM_MANAGE),
                Transition("pause", setOf(LIVE), PAUSED, ConversationPermissions.FIRM_MANAGE),
                Transition("resume", setOf(PAUSED), LIVE, ConversationPermissions.FIRM_MANAGE),
            ),
        )

    /** Whether inbound mail still lands in Triage (every status but `paused`). */
    fun receives(status: String): Boolean = status != PAUSED

    /** The first message makes a mailbox in set-up or testing live. */
    fun goesLiveOnMail(status: String): Boolean = status == SETUP || status == TESTING
}

/**
 * Triage item (demo `LIFE.tri`, contract statuses): new → assigned → done, snoozed on the side. Moves are commands
 * with their own routes: `assign` (also reopens a done item), `snooze` (until a time; the sweep wakes it), `done` (with
 * a resolution). `file` and `priority` change fields only. Subject and sender are personal data and stay sealed.
 */
object TriageItemKind : RecordKind {
    const val NEW = "new"
    const val ASSIGNED = "assigned"
    const val SNOOZED = "snoozed"
    const val DONE = "done"

    const val ASSIGN = "assign"
    const val SNOOZE = "snooze"
    const val CLOSE = "done"
    const val FILE = "file"
    const val PRIORITY = "priority"

    const val ASSIGNEE_ID = "assigneeId"
    const val SNOOZED_UNTIL = "snoozedUntil"
    const val RESOLUTION = "resolution"
    const val CLIENT_ID = "clientId"
    const val ENTITY_ID = "entityId"
    const val THREAD_ID = "threadId"
    const val SUBJECT = "subject"
    const val FROM_ADDRESS = "fromAddress"

    override val type = "triage_item"
    override val table = RecordTables.TRIAGE_ITEM
    override val initialStatus = NEW
    override val writePermission = ConversationPermissions.TRIAGE_MANAGE
    override val editable = false
    override val movesAreCommands = true
    override val sealedFields = setOf(SUBJECT, FROM_ADDRESS)

    override val machine =
        StateMachine<TransitionContext>(
            type,
            mapOf(NEW to Tone.WARNING, ASSIGNED to Tone.INFO, SNOOZED to Tone.NEUTRAL, DONE to Tone.SUCCESS),
            listOf(
                Transition(
                    ASSIGN,
                    setOf(NEW, ASSIGNED, SNOOZED, DONE),
                    ASSIGNED,
                    ConversationPermissions.TRIAGE_MANAGE,
                    listOf(ASSIGNEE_ID),
                ),
                Transition(SNOOZE, setOf(NEW, ASSIGNED), SNOOZED, ConversationPermissions.TRIAGE_MANAGE, listOf("until")),
                Transition(CLOSE, setOf(NEW, ASSIGNED, SNOOZED), DONE, ConversationPermissions.TRIAGE_MANAGE, listOf(RESOLUTION)),
            ),
        )

    override fun commands(record: StoredRecord): List<RecordAction> =
        listOf(
            RecordAction(FILE, ActionKind.COMMAND, input = listOf(CLIENT_ID, ENTITY_ID, "saveAttachments")),
            RecordAction(PRIORITY, ActionKind.COMMAND, input = listOf(PRIORITY)),
        )
}

/**
 * Thread (contract statuses `open`, `archived`): one conversation per client group, made by inbound mail in slice A.
 * Its routes come with slice B. The subject is personal data and stays sealed.
 */
object ThreadKind : RecordKind {
    const val OPEN = "open"
    const val ARCHIVED = "archived"

    override val type = "thread"
    override val table = RecordTables.THREAD
    override val initialStatus = OPEN
    override val writePermission = ConversationPermissions.TRIAGE_MANAGE
    override val sealedFields = setOf("subject")

    override val machine =
        StateMachine<TransitionContext>(
            type,
            mapOf(OPEN to Tone.INFO, ARCHIVED to Tone.NEUTRAL),
            listOf(
                Transition("archive", setOf(OPEN), ARCHIVED, ConversationPermissions.TRIAGE_MANAGE),
                Transition("reopen", setOf(ARCHIVED), OPEN, ConversationPermissions.TRIAGE_MANAGE),
            ),
        )
}

/**
 * Message (contract statuses `received`, `read`, `sent`): one e-mail or chat message of a thread. Inbound mail makes
 * `received` ones in slice A; the routes come with slice B. The body is personal data and stays sealed.
 */
object MessageKind : RecordKind {
    const val RECEIVED = "received"
    const val READ = "read"
    const val SENT = "sent"

    override val type = "message"
    override val table = RecordTables.MESSAGE
    override val initialStatus = RECEIVED
    override val writePermission = ConversationPermissions.MAIL_READ
    override val editable = false
    override val sealedFields = setOf("body")

    override val machine =
        StateMachine<TransitionContext>(
            type,
            mapOf(RECEIVED to Tone.INFO, READ to Tone.NEUTRAL, SENT to Tone.SUCCESS),
            listOf(
                Transition("read", setOf(RECEIVED), READ, ConversationPermissions.MAIL_READ),
                Transition("unread", setOf(READ), RECEIVED, ConversationPermissions.MAIL_READ),
            ),
        )
}

/** Every record type of the service, by type key (the `resource` of `@Requires`). */
class RecordKinds(
    kinds: List<RecordKind>,
) {
    private val byType = kinds.associateBy { it.type }

    fun of(type: String): RecordKind? = byType[type]

    companion object {
        val ALL = RecordKinds(listOf(MailboxKind, TriageItemKind, ThreadKind, MessageKind))
    }
}
