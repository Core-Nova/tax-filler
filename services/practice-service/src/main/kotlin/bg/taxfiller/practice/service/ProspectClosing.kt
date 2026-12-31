package bg.taxfiller.practice.service

import bg.taxfiller.practice.event.PracticeEventRecorder
import bg.taxfiller.practice.model.Actor
import bg.taxfiller.practice.model.ClientGroupKind
import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.RecordRef
import java.time.Clock
import java.util.UUID

/**
 * A lead's prospect client group follows the lead (V47): lost with it, open again with it. Written like any other move
 * (version, history line, `practice.client.status_changed.v1`), so compliance-service starts or clears the retention of
 * its AML file. A group that became a client, or was never made, is left alone. Call inside a firm transaction.
 */
class ProspectClosing(
    private val store: RecordStore,
    private val events: PracticeEventRecorder,
    private val clock: Clock,
) {
    fun lost(
        firmId: UUID,
        clientId: UUID,
        actor: Actor,
    ) = move(firmId, clientId, actor, ClientGroupKind.PROSPECT to ClientGroupKind.LOST)

    fun reopened(
        firmId: UUID,
        clientId: UUID,
        actor: Actor,
    ) = move(firmId, clientId, actor, ClientGroupKind.LOST to ClientGroupKind.PROSPECT)

    private fun move(
        firmId: UUID,
        clientId: UUID,
        actor: Actor,
        statuses: Pair<String, String>,
    ) {
        val (from, to) = statuses
        val row = store.reader.findForUpdate(ClientGroupKind.table, firmId, clientId)?.takeIf { it.status == from } ?: return
        val client = store.rows.toModel(row)
        val now = clock.instant()
        store.writer.update(
            ClientGroupKind.table,
            store.rows.toRow(client.copy(version = client.version + 1, status = to, updatedAt = now)),
        )
        val line = HistoryLine(now, actor.historyId, HistoryKind.TRANSITION, from = from, to = to)
        store.activity.add(RecordRef(firmId, ClientGroupKind.type, clientId), line)
        events.clientStatusChanged(firmId, actor.eventId, clientId, from, to)
    }
}
