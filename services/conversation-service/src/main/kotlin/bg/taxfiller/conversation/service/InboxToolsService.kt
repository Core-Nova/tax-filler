package bg.taxfiller.conversation.service

import bg.taxfiller.conversation.event.ConversationEventRecorder
import bg.taxfiller.conversation.model.Caller
import bg.taxfiller.conversation.model.FeatureFlags
import bg.taxfiller.conversation.model.StoredRecord
import bg.taxfiller.conversation.model.TriageItemKind
import bg.taxfiller.conversation.model.ValidationFailedException
import bg.taxfiller.conversation.repository.InboxSettingsStore
import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.RecordRef
import bg.taxfiller.web.NotFoundException
import java.time.Duration
import java.time.Instant
import java.util.UUID

/** Where the message and mail paths tell the inbox that a member or the client answered a thread (AF37). */
interface InboxHooks {
    /** A member wrote to the thread: the first such reply stops the first-reply clock of its open items. */
    fun memberReplied(
        firmId: UUID,
        threadId: UUID,
        by: String,
        at: Instant,
    )

    /** A contact wrote to the thread: an item waiting on the client goes back to its assignee (or to new). */
    fun contactReplied(
        firmId: UUID,
        threadId: UUID,
        at: Instant,
    )

    companion object {
        val NONE =
            object : InboxHooks {
                override fun memberReplied(
                    firmId: UUID,
                    threadId: UUID,
                    by: String,
                    at: Instant,
                ) = Unit

                override fun contactReplied(
                    firmId: UUID,
                    threadId: UUID,
                    at: Instant,
                ) = Unit
            }
    }
}

/** The firm's inbox settings as the routes answer them. */
data class InboxSettings(
    val firstReplyHours: Int?,
)

/** What the inbox tools need besides the record core: the flag, the settings, the members' directory and the events. */
class InboxToolsParts(
    val sla: InboxSla,
    val settings: InboxSettingsStore,
    val members: bg.taxfiller.conversation.repository.MemberDirectory,
    val events: ConversationEventRecorder,
)

/**
 * The first-reply clock (AF37): the flag, the firm's hours and what a triage item's response says of them. Small and
 * apart from [InboxToolsService] so that the record views can use it without a cycle.
 */
class InboxSla(
    private val flags: FeatureFlags,
    private val settings: InboxSettingsStore,
    private val clock: java.time.Clock,
) {
    fun enabled(firmId: UUID): Boolean = flags.enabled(FeatureFlags.INBOX_TOOLS, firmId.toString(), emptySet())

    fun hours(firmId: UUID): Int? = settings.firstReplyHours(firmId)

    /**
     * [records] (triage items opened for the response) with `firstReplyDueAt` and `overdue` added, for the response
     * only; unchanged while the flag is off or the firm has no first-reply hours. Runs in the caller's firm transaction.
     */
    fun decorate(
        caller: Caller,
        records: List<StoredRecord>,
    ): List<StoredRecord> {
        if (records.isEmpty() || !enabled(caller.firmId)) return records
        val hours = hours(caller.firmId) ?: return records
        val now = clock.instant()
        return records.map { record ->
            val due = record.createdAt.plus(Duration.ofHours(hours.toLong()))
            val copy = record.data.deepCopy()
            copy.put(DUE, due.toString())
            copy.put(OVERDUE, running(record) && due.isBefore(now))
            record.copy(data = copy)
        }
    }

    private fun running(record: StoredRecord): Boolean = record.status in RUNNING && !record.data.hasNonNull(TriageItemKind.FIRST_REPLY_AT)

    private companion object {
        const val DUE = "firstReplyDueAt"
        const val OVERDUE = "overdue"
        val RUNNING = setOf(TriageItemKind.NEW, TriageItemKind.ASSIGNED)
    }
}

/**
 * The firm inbox tools (AF37, flag `firm.inbox_tools`, read per firm): the first-reply time a firm sets, the overdue
 * flag computed when an item is read (creation time plus the hours, nothing stored per item beyond `firstReplyAt`),
 * assignment only to active members, and the thread hooks that stop the clock when a member answers and take a
 * waiting item back when the client does. The first-reply clock runs for `new` and `assigned` items only: a snoozed,
 * waiting or done item is never overdue. No tax-year logic, no personal data: ids, codes and times only.
 */
class InboxToolsService(
    core: RecordCore,
    private val parts: InboxToolsParts,
) : InboxHooks {
    private val store = core.store
    private val transactions = core.transactions
    private val clock = core.clock

    fun enabled(firmId: UUID): Boolean = parts.sla.enabled(firmId)

    /** The settings, in the caller's firm; 404 while the flag is off. */
    fun settings(caller: Caller): InboxSettings {
        requireOn(caller.firmId)
        return transactions.inFirm(caller.firmId) { InboxSettings(parts.settings.firstReplyHours(caller.firmId)) }
    }

    fun saveSettings(
        caller: Caller,
        hours: Int?,
    ): InboxSettings {
        requireOn(caller.firmId)
        if (hours != null && hours !in HOURS) throw ValidationFailedException(FIRST_REPLY_HOURS, "out_of_range")
        transactions.inFirm(caller.firmId) { parts.settings.saveFirstReplyHours(caller.firmId, hours, caller.actorId, clock.instant()) }
        return InboxSettings(hours)
    }

    /** The cut-off of the `overdue` list: items made before it with no reply are overdue; the epoch (nothing) with no SLA or flag. */
    fun overdueBefore(caller: Caller): Instant {
        if (!enabled(caller.firmId)) return Instant.EPOCH
        val hours = transactions.inFirm(caller.firmId) { parts.settings.firstReplyHours(caller.firmId) } ?: return Instant.EPOCH
        return clock.instant().minus(Duration.ofHours(hours.toLong()))
    }

    /** 400 `input.assigneeId` `not_a_member` unless [assignee] is an active member of the caller's firm (flag on only). */
    fun requireMember(
        caller: Caller,
        assignee: UUID,
    ) {
        if (!enabled(caller.firmId)) return
        val active = transactions.inFirm(caller.firmId) { parts.members.active(caller.firmId, listOf(assignee.toString())) }
        if (assignee.toString() !in active) throw ValidationFailedException("input.${TriageItemKind.ASSIGNEE_ID}", "not_a_member")
    }

    /** 404 for the `wait` move while the flag is off. */
    fun requireOn(firmId: UUID) {
        if (!enabled(firmId)) throw NotFoundException()
    }

    override fun memberReplied(
        firmId: UUID,
        threadId: UUID,
        by: String,
        at: Instant,
    ) {
        if (!enabled(firmId)) return
        open(firmId, threadId).filter { !it.data.hasNonNull(TriageItemKind.FIRST_REPLY_AT) }.forEach { item ->
            val data = item.data.deepCopy().put(TriageItemKind.FIRST_REPLY_AT, at.toString())
            save(
                item.copy(version = item.version + 1, data = data, updatedAt = at),
                by,
                HistoryLine(at, by, HistoryKind.EDITED, changes = listOf(TriageItemKind.FIRST_REPLY_AT)),
            )
        }
    }

    override fun contactReplied(
        firmId: UUID,
        threadId: UUID,
        at: Instant,
    ) {
        if (!enabled(firmId)) return
        open(firmId, threadId).filter { it.status == TriageItemKind.WAITING }.forEach { item ->
            val back = if (item.data.hasNonNull(TriageItemKind.ASSIGNEE_ID)) TriageItemKind.ASSIGNED else TriageItemKind.NEW
            TriageItemKind.system.move(item.status, back, Unit)
            val line = HistoryLine(at, SYSTEM, HistoryKind.TRANSITION, from = item.status, to = back)
            val moved = item.copy(version = item.version + 1, status = back, updatedAt = at)
            save(moved, SYSTEM, line)
            parts.events.triageItemChanged(null, factsOf(moved))
        }
    }

    private fun open(
        firmId: UUID,
        threadId: UUID,
    ): List<StoredRecord> =
        store.reader
            .withField(TriageItemKind.table, firmId, THREAD_ID, threadId.toString())
            .map(store.rows::toModel)
            .filter { it.status != TriageItemKind.DONE }

    private fun save(
        record: StoredRecord,
        by: String,
        line: HistoryLine,
    ) {
        store.writer.update(TriageItemKind.table, store.rows.toRow(record))
        store.activity.add(RecordRef(record.firmId, TriageItemKind.type, record.id), line.copy(actorId = by))
    }

    private companion object {
        const val FIRST_REPLY_HOURS = "firstReplyHours"
        const val THREAD_ID = "threadId"
        const val SYSTEM = "system"
        val HOURS = 1..720
    }
}
