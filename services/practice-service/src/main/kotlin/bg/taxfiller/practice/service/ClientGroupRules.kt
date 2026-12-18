package bg.taxfiller.practice.service

import bg.taxfiller.practice.event.PracticeEventRecorder
import bg.taxfiller.practice.mapper.RecordRowMapper
import bg.taxfiller.practice.model.ClientGroupKind
import bg.taxfiller.practice.model.RecordChange
import bg.taxfiller.practice.model.RecordTables
import bg.taxfiller.practice.model.StoredRecord
import bg.taxfiller.practice.model.TransitionContext
import bg.taxfiller.practice.model.ValidationFailedException
import bg.taxfiller.practice.repository.RecordReader
import bg.taxfiller.records.Transition
import com.fasterxml.jackson.databind.node.ObjectNode
import java.time.LocalDate
import java.time.format.DateTimeParseException
import java.util.UUID

/**
 * Client groups: offboarding takes the handover date, taking back clears it; every move is announced as
 * `practice.client.status_changed.v1`. `leadId` and `restricted` are shown from the client's assignment. Becoming
 * former removes the client's portal access when `firm.data_protection` is on ([FormerClientPortal], AF28).
 */
class ClientGroupRules(
    private val reader: RecordReader,
    private val rows: RecordRowMapper,
    private val events: PracticeEventRecorder,
    private val former: FormerClientPortal? = null,
) : RecordRules {
    override val type = ClientGroupKind.type

    override fun clientIdOf(draft: Draft): UUID = draft.id

    override fun moving(
        context: TransitionContext,
        move: Transition<TransitionContext>,
    ): ObjectNode {
        val data = context.record.data.deepCopy()
        when (move.to) {
            ClientGroupKind.LEAVING -> data.put(ClientGroupKind.HANDOVER_DATE, handoverDate(context.input).toString())
            ClientGroupKind.CLIENT -> data.remove(ClientGroupKind.HANDOVER_DATE)
        }
        return data
    }

    override fun saved(change: RecordChange) {
        val before = change.before ?: return
        val after = change.after ?: return
        if (before.status == after.status) return
        events.clientStatusChanged(after.firmId, change.caller.actorId, after.id, before.status, after.status)
        former?.statusChanged(change)
    }

    override fun decorate(
        firmId: UUID,
        records: List<StoredRecord>,
    ): List<StoredRecord> {
        val assignments =
            reader
                .byClients(RecordTables.ASSIGNMENT, firmId, records.map { it.id })
                .map(rows::toModel)
                .associateBy { it.clientId }
        return records.map { record ->
            val data = record.data.deepCopy()
            val assignment = assignments[record.id]?.data
            assignment?.path(LEAD_ID)?.takeIf { it.isTextual }?.let { data.set<ObjectNode>(LEAD_ID, it) }
            data.put(RESTRICTED, assignment?.path(RESTRICTED)?.asBoolean(false) ?: false)
            record.copy(data = data)
        }
    }

    private fun handoverDate(input: Map<String, Any?>): LocalDate {
        val value =
            input[ClientGroupKind.HANDOVER_DATE] as? String ?: throw ValidationFailedException(ClientGroupKind.HANDOVER_DATE, "required")
        return try {
            LocalDate.parse(value)
        } catch (_: DateTimeParseException) {
            throw ValidationFailedException(ClientGroupKind.HANDOVER_DATE, "invalid")
        }
    }

    private companion object {
        const val LEAD_ID = "leadId"
        const val RESTRICTED = "restricted"
    }
}
