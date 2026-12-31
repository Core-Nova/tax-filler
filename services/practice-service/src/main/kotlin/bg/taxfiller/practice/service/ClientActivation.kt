package bg.taxfiller.practice.service

import bg.taxfiller.practice.entity.RecordRow
import bg.taxfiller.practice.event.PracticeEventRecorder
import bg.taxfiller.practice.event.SearchDocFacts
import bg.taxfiller.practice.model.Actor
import bg.taxfiller.practice.model.ClientGroupKind
import bg.taxfiller.practice.model.RecordTables
import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.RecordRef
import java.time.Clock
import java.util.UUID

/**
 * A prospect becomes a client when one of its proposals is signed or an engagement of it starts: never by hand. The
 * move is written like any other (version, history line, `practice.client.status_changed.v1`) in the transaction of
 * the change that caused it. One closed as lost (V47) becomes a client the same way. Any other status is left alone, so it may run more than once. Call inside a firm transaction.
 * When the firm requires an approved AML file first ([AmlGate], flag `firm.aml_required`), the prospect waits and the
 * approval (`compliance.aml.approved.v1`) finishes the move.
 */
class ClientActivation(
    private val store: RecordStore,
    private val events: PracticeEventRecorder,
    private val clock: Clock,
    private val gate: AmlGate = AmlGate.NONE,
) {
    private val closing = ProspectClosing(store, events, clock)

    fun activate(
        firmId: UUID,
        clientId: UUID,
        actor: Actor,
    ) {
        val row = store.reader.findForUpdate(RecordTables.CLIENT_GROUP, firmId, clientId) ?: return
        if (row.status !in OPEN) return
        if (gate.holds(firmId, clientId)) {
            // V47: someone closed as lost signed after all: not lost any more, and waits like any prospect
            if (row.status == ClientGroupKind.LOST) closing.reopened(firmId, clientId, actor)
            return
        }
        makeClient(row, actor)
    }

    /** The approval a prospect waited for came; one closed as lost meanwhile stays closed. */
    fun finishWaiting(
        firmId: UUID,
        clientId: UUID,
        actor: Actor,
    ) {
        val row = store.reader.findForUpdate(RecordTables.CLIENT_GROUP, firmId, clientId) ?: return
        if (row.status == ClientGroupKind.PROSPECT) makeClient(row, actor)
    }

    private fun makeClient(
        row: RecordRow,
        actor: Actor,
    ) {
        val firmId = row.firmId
        val clientId = row.id
        val now = clock.instant()
        val client = store.rows.toModel(row)
        val move = ClientGroupKind.activation.move(row.status, ClientGroupKind.CLIENT, Unit)
        val updated = client.copy(version = client.version + 1, status = move.to, updatedAt = now)
        store.writer.update(RecordTables.CLIENT_GROUP, store.rows.toRow(updated))
        store.activity.add(
            RecordRef(firmId, ClientGroupKind.type, clientId),
            HistoryLine(now, actor.historyId, HistoryKind.TRANSITION, from = row.status, to = ClientGroupKind.CLIENT),
        )
        events.clientStatusChanged(firmId, actor.eventId, clientId, row.status, ClientGroupKind.CLIENT)
        val name =
            client.data
                .path("name")
                .takeIf { it.isTextual }
                ?.asText()
        events.searchDocUpserted(firmId, actor.eventId, SearchDocFacts(ClientGroupKind.type, clientId, clientId, updated.status, name))
    }

    private companion object {
        val OPEN = setOf(ClientGroupKind.PROSPECT, ClientGroupKind.LOST)
    }
}
