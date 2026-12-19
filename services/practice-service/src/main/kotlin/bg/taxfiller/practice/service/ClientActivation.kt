package bg.taxfiller.practice.service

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
 * the change that caused it. Any other status is left alone, so it may run more than once. Call inside a firm transaction.
 * When the firm requires an approved AML file first ([AmlGate], flag `firm.aml_required`), the prospect waits and the
 * approval (`compliance.aml.approved.v1`) finishes the move.
 */
class ClientActivation(
    private val store: RecordStore,
    private val events: PracticeEventRecorder,
    private val clock: Clock,
    private val gate: AmlGate = AmlGate.NONE,
) {
    fun activate(
        firmId: UUID,
        clientId: UUID,
        actor: Actor,
    ) {
        val row = store.reader.findForUpdate(RecordTables.CLIENT_GROUP, firmId, clientId) ?: return
        if (row.status != ClientGroupKind.PROSPECT) return
        if (gate.holds(firmId, clientId)) return
        val now = clock.instant()
        val client = store.rows.toModel(row)
        val move = ClientGroupKind.activation.move(row.status, ClientGroupKind.CLIENT, Unit)
        val updated = client.copy(version = client.version + 1, status = move.to, updatedAt = now)
        store.writer.update(RecordTables.CLIENT_GROUP, store.rows.toRow(updated))
        store.activity.add(
            RecordRef(firmId, ClientGroupKind.type, clientId),
            HistoryLine(now, actor.historyId, HistoryKind.TRANSITION, from = ClientGroupKind.PROSPECT, to = ClientGroupKind.CLIENT),
        )
        events.clientStatusChanged(firmId, actor.eventId, clientId, ClientGroupKind.PROSPECT, ClientGroupKind.CLIENT)
        val name =
            client.data
                .path("name")
                .takeIf { it.isTextual }
                ?.asText()
        events.searchDocUpserted(firmId, actor.eventId, SearchDocFacts(ClientGroupKind.type, clientId, clientId, updated.status, name))
    }
}
