package bg.taxfiller.work.service

import bg.taxfiller.records.DuplicateRecordException
import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.RecordRef
import bg.taxfiller.records.Transition
import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.MeetingKind
import bg.taxfiller.work.model.RecordChange
import bg.taxfiller.work.model.RecordTables
import bg.taxfiller.work.model.SlotKind
import bg.taxfiller.work.model.StoredRecord
import bg.taxfiller.work.model.TransitionContext
import bg.taxfiller.work.model.ValidationFailedException
import bg.taxfiller.work.model.WorkPermissions
import com.fasterxml.jackson.databind.node.ObjectNode
import java.time.Clock
import java.util.UUID

/**
 * Meetings: with a client group the caller may book for (`meeting.write`; a hidden restricted client is 400
 * `not_found` on `clientId`), ending after they start. A meeting may take a free booking slot (`slotId`; a booked or
 * missing one is 400 `not_free` / `not_found`); without a host it takes the slot's member. Cancelling clears the slot,
 * and cancelling, deleting or moving to another slot frees the one it held. `done` may save `input.notes` (never in
 * the history line).
 */
class MeetingRules(
    private val clients: ClientReferences,
    private val store: RecordStore,
    private val slots: SlotBookings,
) : RecordRules {
    override val type = MeetingKind.type

    override fun prepare(draft: Draft): ObjectNode {
        val data = draft.data.deepCopy()
        val clientId = uuidIn(data, RecordRules.CLIENT_ID) ?: throw ValidationFailedException(RecordRules.CLIENT_ID, "required")
        clients.requireSameClient(draft.before, clientId)
        clients.requireClient(draft.caller, clientId, WorkPermissions.MEETING_WRITE)
        TimeRules.requireAfter(TimeRules.instantIn(data.path(START).asText()), TimeRules.instantIn(data.path(END).asText()), END)
        val slotId = uuidIn(data, MeetingKind.SLOT_ID)
        if (slotId != null && slotId != slotOf(draft.before)) {
            val slot =
                store.reader.find(RecordTables.SLOT, draft.caller.firmId, slotId)?.let(store.rows::toModel)
                    ?: throw ValidationFailedException(MeetingKind.SLOT_ID, "not_found")
            if (slot.status != SlotKind.FREE) throw ValidationFailedException(MeetingKind.SLOT_ID, "not_free")
            if (!data.has(HOST_ID)) {
                slot.data
                    .path(MEMBER_ID)
                    .takeIf { it.isTextual }
                    ?.let { data.put(HOST_ID, it.asText()) }
            }
        }
        return data
    }

    override fun moving(
        context: TransitionContext,
        move: Transition<TransitionContext>,
    ): ObjectNode {
        val data = context.record.data.deepCopy()
        when (move.to) {
            MeetingKind.DONE -> MoveInputs.text(context, MeetingKind.NOTES, MAX_NOTES)?.let { data.put(MeetingKind.NOTES, it) }
            MeetingKind.CANCELLED -> data.remove(MeetingKind.SLOT_ID)
        }
        return data
    }

    override fun saved(change: RecordChange) {
        val held = slotOf(change.before)
        val wanted = slotOf(change.after)
        if (held == wanted) return
        held?.let { slots.release(change.caller, it) }
        if (wanted != null) slots.book(change.caller, wanted, change.after!!.id)
    }

    /** The slot [meeting] holds: none once cancelled or deleted. */
    private fun slotOf(meeting: StoredRecord?): UUID? =
        meeting?.takeIf { it.status != MeetingKind.CANCELLED }?.let { uuidIn(it.data, MeetingKind.SLOT_ID) }

    private companion object {
        const val START = "start"
        const val END = "end"
        const val HOST_ID = "hostId"
        const val MEMBER_ID = "memberId"
        const val MAX_NOTES = 4000
    }
}

/**
 * Booking slots: a member's time from `start` to after it (`before_start`), one per member and start (409
 * `duplicate`). Firm-wide (no client). A booked slot is not deleted (`booked`).
 */
class SlotRules(
    private val store: RecordStore,
) : RecordRules {
    override val type = SlotKind.type

    override fun prepare(draft: Draft): ObjectNode {
        val data = draft.data
        val start = data.path(START).asText()
        TimeRules.requireAfter(TimeRules.instantIn(start), TimeRules.instantIn(data.path(END).asText()), END)
        val member = data.path(MEMBER_ID).asText()
        val taken =
            store.reader
                .withField(RecordTables.SLOT, draft.caller.firmId, MEMBER_ID, member)
                .any {
                    it.id != draft.id &&
                        store.rows
                            .toModel(it)
                            .data
                            .path(START)
                            .asText() == start
                }
        if (taken) throw DuplicateRecordException()
        return data
    }

    override fun clientIdOf(draft: Draft): UUID? = null

    override fun deleteBlocker(record: StoredRecord): String? = if (record.status == SlotKind.BOOKED) "booked" else null

    private companion object {
        const val START = "start"
        const val END = "end"
        const val MEMBER_ID = "memberId"
    }
}

/**
 * Books and frees slots for meetings, in the meeting's transaction: free → booked with the meeting's id, and back. Each
 * change is a new version of the slot with a history line naming who booked or freed it.
 */
class SlotBookings(
    private val store: RecordStore,
    private val clock: Clock,
) {
    fun book(
        caller: Caller,
        slotId: UUID,
        meetingId: UUID,
    ) {
        val slot = locked(caller, slotId) ?: throw ValidationFailedException(MeetingKind.SLOT_ID, "not_found")
        if (slot.status != SlotKind.FREE) throw ValidationFailedException(MeetingKind.SLOT_ID, "not_free")
        save(caller, slot, SlotKind.BOOKED, slot.data.deepCopy().put(SlotKind.MEETING_ID, meetingId.toString()))
    }

    fun release(
        caller: Caller,
        slotId: UUID,
    ) {
        val slot = locked(caller, slotId) ?: return
        if (slot.status != SlotKind.BOOKED) return
        save(caller, slot, SlotKind.FREE, slot.data.deepCopy().apply { remove(SlotKind.MEETING_ID) })
    }

    private fun locked(
        caller: Caller,
        slotId: UUID,
    ): StoredRecord? = store.reader.findForUpdate(RecordTables.SLOT, caller.firmId, slotId)?.let(store.rows::toModel)

    private fun save(
        caller: Caller,
        slot: StoredRecord,
        status: String,
        data: ObjectNode,
    ) {
        val move = SlotKind.bookings.move(slot.status, status, TransitionContext(caller, slot, emptyMap()))
        val now = clock.instant()
        store.writer.update(
            RecordTables.SLOT,
            store.rows.toRow(slot.copy(version = slot.version + 1, status = move.to, data = data, updatedAt = now)),
        )
        val line = HistoryLine(now, caller.actorId, HistoryKind.TRANSITION, from = slot.status, to = status)
        store.activity.add(RecordRef(caller.firmId, SlotKind.type, slot.id), line)
    }
}
