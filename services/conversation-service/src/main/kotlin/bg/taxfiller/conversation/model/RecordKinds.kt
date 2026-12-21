package bg.taxfiller.conversation.model

import bg.taxfiller.records.ActionKind
import bg.taxfiller.records.RecordAction
import bg.taxfiller.records.RecordLifecycle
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

    /** Whether the record has the shared edit (`PATCH`); triage items change by command only. */
    val editable: Boolean get() = true

    /** Whether the record has the shared delete (`DELETE`); threads are archived, never deleted. */
    val deletable: Boolean get() = editable

    /**
     * Fields of `data` the server keeps for itself (keyed search indexes such as a sender's or a subject's): never in a
     * response (the `*Data` DTO has no such field) and never named in a history line.
     */
    val indexFields: Set<String> get() = emptySet()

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

    /**
     * Whether its moves go on while [ownLock] holds: a sent e-mail no longer changes, but the provider still reports it
     * opened, replied or bounced.
     */
    val movesWhenLocked: Boolean get() = false

    /**
     * Machines the service moves records with outside `/transitions` (an event, a sweep, a command's own route): the
     * logic that makes those moves asks them, and `GET /v1/record-kinds` serves them with [machine]'s (AF52).
     */
    val otherMoves: List<StateMachine<*>> get() = emptyList()

    /** The lifecycle `GET /v1/record-kinds` serves: [machine] and [otherMoves], never a copy. */
    fun lifecycle(): RecordLifecycle = machine.lifecycle(initialStatus, otherMoves)

    /** Statuses a record is created in (a message is `received` or, from a member, `sent`); [initialStatus] is the first. */
    val creationStatuses: Set<String> get() = setOf(initialStatus)
}

/** The tables of the record types; repositories accept no other names. */
object RecordTables {
    const val MAILBOX = "mailbox"
    const val TRIAGE_ITEM = "triage_item"
    const val THREAD = "thread"
    const val MESSAGE = "message"
    const val MAIL = "mail"
    const val TEMPLATE = "template"
    val ALL = setOf(MAILBOX, TRIAGE_ITEM, THREAD, MESSAGE, MAIL, TEMPLATE)
}

/** Catalogue keys used here (contracts/permissions/catalogue.yaml). */
object ConversationPermissions {
    const val FIRM_MANAGE = "firm.manage"
    const val MAIL_READ = "mail.read"
    const val MAIL_SEND = "mail.send"
    const val TRIAGE_MANAGE = "triage.manage"
    const val CLIENT_RESTRICTED_READ = "client.restricted.read"
    const val FIRM_READ = "firm.read"
    const val COMMENT_WRITE = "comment.write"
    const val PORTAL_READ = "portal.read"
    const val PORTAL_MESSAGE = "portal.message"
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

    private val tones = mapOf(SETUP to Tone.WARNING, TESTING to Tone.INFO, LIVE to Tone.SUCCESS, PAUSED to Tone.NEUTRAL)

    override val machine =
        StateMachine<TransitionContext>(
            type,
            tones,
            listOf(
                Transition("test", setOf(SETUP), TESTING, ConversationPermissions.FIRM_MANAGE),
                Transition("pause", setOf(LIVE), PAUSED, ConversationPermissions.FIRM_MANAGE),
                Transition("resume", setOf(PAUSED), LIVE, ConversationPermissions.FIRM_MANAGE),
            ),
        )

    /** The first inbound message makes a mailbox in set-up or testing live (`InboundMailService`). */
    val arrival =
        StateMachine<Unit>(
            type,
            tones,
            listOf(Transition("live", setOf(SETUP, TESTING), LIVE, ConversationPermissions.FIRM_MANAGE, automatic = "first inbound mail")),
            isSystem = { true },
        )

    override val otherMoves get() = listOf(arrival)

    /** Whether inbound mail still lands in Triage (every status but `paused`). */
    fun receives(status: String): Boolean = status != PAUSED

    /** The first message makes a mailbox in set-up or testing live. */
    fun goesLiveOnMail(status: String): Boolean = status == SETUP || status == TESTING
}

/**
 * Triage item (demo `LIFE.tri`, contract statuses): new → assigned → done, snoozed on the side. Moves are commands
 * with their own routes: `assign` (also reopens a done item), `snooze` (until a time; the sweep wakes it), `done` (with
 * a resolution), `to-task` (done with resolution `task`, asking work-service for a task). `file` and `priority` change
 * fields only. Subject, sender and the title of the task it became are personal data and stay sealed.
 */
object TriageItemKind : RecordKind {
    const val NEW = "new"
    const val ASSIGNED = "assigned"
    const val SNOOZED = "snoozed"
    const val DONE = "done"

    /** Waiting on the client (AF37, flag `firm.inbox_tools`): the ball is in the client's court; no first-reply clock runs. */
    const val WAITING = "waiting"

    const val ASSIGN = "assign"
    const val WAIT = "wait"
    const val SNOOZE = "snooze"
    const val CLOSE = "done"
    const val FILE = "file"
    const val PRIORITY = "priority"
    const val TO_TASK = "to-task"

    const val ASSIGNEE_ID = "assigneeId"

    /** The account of the member who was away when the system gave the item to their cover (AF05); server-owned. */
    const val COVERED_FOR = "coveredFor"
    const val SNOOZED_UNTIL = "snoozedUntil"

    /** When a member first answered the item's thread (AF37); server-owned. */
    const val FIRST_REPLY_AT = "firstReplyAt"
    const val RESOLUTION = "resolution"
    const val CLIENT_ID = "clientId"
    const val ENTITY_ID = "entityId"
    const val THREAD_ID = "threadId"

    /** The firm e-mail a hard bounce item is about (AX08); server-owned. */
    const val MAIL_ID = "mailId"
    const val SUBJECT = "subject"
    const val FROM_ADDRESS = "fromAddress"
    const val TASK_ID = "taskId"
    const val TASK_TITLE = "taskTitle"

    override val type = "triage_item"
    override val table = RecordTables.TRIAGE_ITEM
    override val initialStatus = NEW
    override val writePermission = ConversationPermissions.TRIAGE_MANAGE
    override val editable = false
    override val movesAreCommands = true
    override val sealedFields = setOf(SUBJECT, FROM_ADDRESS, TASK_TITLE)

    private val tones =
        mapOf(NEW to Tone.WARNING, ASSIGNED to Tone.INFO, WAITING to Tone.NEUTRAL, SNOOZED to Tone.NEUTRAL, DONE to Tone.SUCCESS)

    override val machine =
        StateMachine<TransitionContext>(
            type,
            tones,
            listOf(
                Transition(
                    ASSIGN,
                    setOf(NEW, ASSIGNED, WAITING, SNOOZED, DONE),
                    ASSIGNED,
                    ConversationPermissions.TRIAGE_MANAGE,
                    listOf(ASSIGNEE_ID),
                ),
                Transition(WAIT, setOf(NEW, ASSIGNED), WAITING, ConversationPermissions.TRIAGE_MANAGE),
                Transition(SNOOZE, setOf(NEW, ASSIGNED, WAITING), SNOOZED, ConversationPermissions.TRIAGE_MANAGE, listOf("until")),
                Transition(CLOSE, setOf(NEW, ASSIGNED, WAITING, SNOOZED), DONE, ConversationPermissions.TRIAGE_MANAGE, listOf(RESOLUTION)),
            ),
        )

    /**
     * What the service does to an item itself: gives it to the cover of an absent member, wakes a snoozed item when its
     * time is up (to its assignee, else back to new) and takes a waiting item back when the contact answers.
     */
    val system =
        StateMachine<Unit>(
            type,
            tones,
            listOf(
                Transition("cover", setOf(NEW), ASSIGNED, ConversationPermissions.TRIAGE_MANAGE, automatic = "absence cover"),
                Transition("wake", setOf(SNOOZED), NEW, ConversationPermissions.TRIAGE_MANAGE, automatic = "snooze sweep"),
                Transition("wake_assigned", setOf(SNOOZED), ASSIGNED, ConversationPermissions.TRIAGE_MANAGE, automatic = "snooze sweep"),
                Transition("answered", setOf(WAITING), NEW, ConversationPermissions.TRIAGE_MANAGE, automatic = "contact reply"),
                Transition(
                    "answered_assigned",
                    setOf(WAITING),
                    ASSIGNED,
                    ConversationPermissions.TRIAGE_MANAGE,
                    automatic = "contact reply",
                ),
            ),
            isSystem = { true },
        )

    override val otherMoves get() = listOf(system)

    override val creationStatuses = setOf(NEW, ASSIGNED)

    override fun commands(record: StoredRecord): List<RecordAction> =
        listOfNotNull(
            RecordAction(FILE, ActionKind.COMMAND, input = listOf(CLIENT_ID, ENTITY_ID, "saveAttachments")),
            RecordAction(PRIORITY, ActionKind.COMMAND, input = listOf(PRIORITY)),
            RecordAction(TO_TASK, ActionKind.COMMAND, input = listOf("title", ASSIGNEE_ID, "due")).takeIf { record.status != DONE },
        )
}

/**
 * Thread (contract statuses `open`, `archived`, both ways): one conversation per client group, tagged by entity, made by
 * inbound mail and by the first chat message of a client. `PATCH` changes the entity tags and the subject only (the
 * client group moves by `file` on its triage item); threads are archived, never deleted. The subject is personal data
 * and stays sealed; `subjectIndex` (a keyed index of the whole subject) is what `q` matches.
 */
object ThreadKind : RecordKind {
    const val OPEN = "open"
    const val ARCHIVED = "archived"

    const val SUBJECT = "subject"
    const val SUBJECT_INDEX = "subjectIndex"
    const val CHANNEL = "channel"
    const val ENTITY_IDS = "entityIds"
    const val MESSAGE_COUNT = "messageCount"
    const val UNREAD_COUNT = "unreadCount"
    const val LAST_MESSAGE_AT = "lastMessageAt"
    const val CHAT = "chat"
    const val EMAIL = "email"

    override val type = "thread"
    override val table = RecordTables.THREAD
    override val initialStatus = OPEN
    override val writePermission = ConversationPermissions.TRIAGE_MANAGE
    override val deletable = false
    override val sealedFields = setOf(SUBJECT)
    override val indexFields = setOf(SUBJECT_INDEX)
    override val readOnlyFields =
        setOf(
            RecordFieldNames.CLIENT_ID,
            CHANNEL,
            MESSAGE_COUNT,
            UNREAD_COUNT,
            LAST_MESSAGE_AT,
            "attachmentsPending",
            "lastDirection",
            "waitingSince",
            "waiting",
            "replyDueAt",
            "overdue",
            "unreadForMe",
        )

    override val machine =
        StateMachine<TransitionContext>(
            type,
            mapOf(OPEN to Tone.INFO, ARCHIVED to Tone.NEUTRAL),
            listOf(
                Transition("archive", setOf(OPEN), ARCHIVED, ConversationPermissions.TRIAGE_MANAGE),
                Transition("reopen", setOf(ARCHIVED), OPEN, ConversationPermissions.TRIAGE_MANAGE),
            ),
        )

    /** A new message reopens an archived thread (`ThreadCounters`). */
    val arrival =
        StateMachine<Unit>(
            type,
            mapOf(OPEN to Tone.INFO, ARCHIVED to Tone.NEUTRAL),
            listOf(Transition("message", setOf(ARCHIVED), OPEN, ConversationPermissions.TRIAGE_MANAGE, automatic = "new message")),
            isSystem = { true },
        )

    override val otherMoves get() = listOf(arrival)
}

/** Field names several record types share. */
object RecordFieldNames {
    const val CLIENT_ID = "clientId"
    const val THREAD_ID = "threadId"
}

/**
 * Message (contract statuses `received`, `read`, `sent`): one e-mail or chat message of a thread. Inbound mail and a
 * portal contact's chat message are `received`; a member's chat message is `sent`. Only `received` and `read` switch
 * (the read state, shared by the firm; the thread's `unreadCount` follows); messages are never edited or deleted. The
 * body is personal data and stays sealed.
 */
object MessageKind : RecordKind {
    const val RECEIVED = "received"
    const val READ = "read"
    const val SENT = "sent"

    const val BODY = "body"
    const val DIRECTION = "direction"
    const val AUTHOR_KIND = "authorKind"
    const val AUTHOR_ID = "authorId"
    const val SENT_AT = "sentAt"
    const val ATTACHMENTS = "attachments"
    const val ABOUT = "about"

    override val type = "message"
    override val table = RecordTables.MESSAGE
    override val initialStatus = RECEIVED
    override val writePermission = ConversationPermissions.MAIL_READ
    override val editable = false
    override val sealedFields = setOf(BODY)
    override val creationStatuses = setOf(RECEIVED, SENT)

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

    /** Every kind in registration order (the record kinds endpoint, AF52). */
    val all: List<RecordKind> = kinds

    companion object {
        val ALL = RecordKinds(listOf(MailboxKind, TriageItemKind, ThreadKind, MessageKind, MailKind, TemplateKind))
    }
}
