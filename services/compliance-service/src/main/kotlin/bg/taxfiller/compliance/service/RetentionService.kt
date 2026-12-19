package bg.taxfiller.compliance.service

import bg.taxfiller.compliance.entity.SweptFile
import bg.taxfiller.compliance.model.AmlFileKind
import bg.taxfiller.compliance.model.Caller
import bg.taxfiller.compliance.model.ClientStatuses
import bg.taxfiller.compliance.model.RetentionPolicy
import bg.taxfiller.compliance.repository.ClientStatusStore
import bg.taxfiller.messaging.ClientStatusChanged
import java.time.LocalDate

/**
 * Retention of the files of former clients (`[verify]`: the period is config, 5 years by default, its legal basis to be
 * checked against ЗМИП). When practice-service reports that a client became `former`, every file of the client gets
 * `keepUntil` = the day the relationship ended (Europe/Sofia) plus the period, by the system with a history line; when
 * the client comes back, `keepUntil` is removed. The sweep deletes a file whose `keepUntil` has passed with its
 * sealed answers and owners, its reminders and its history lines. A redelivered event changes nothing. The client's
 * status and the time of the change are kept (`client_status`), so a file created for a client who is already former
 * gets the same `keepUntil` at once (see [AmlFileRules]), whichever of the event and the file came first.
 */
class RetentionService(
    core: RecordCore,
    private val commands: RecordCommandService,
    private val ports: SweepPorts,
    private val policy: RetentionPolicy,
    private val statuses: ClientStatusStore,
) {
    private val store = core.store
    private val transactions = core.transactions
    private val sealed = core.sealed
    private val clock = core.clock

    fun clientStatusChanged(event: ClientStatusChanged) {
        transactions.inFirm(event.firmId) {
            // the status is kept first, so a file created later finds it; a repeated or older event stops here
            if (statuses.record(event.firmId, event.clientId, event.to, event.occurredAt)) {
                when {
                    event.to == ClientStatuses.FORMER -> setKeepUntil(event, policy.keepUntil(event.occurredAt, AmlFileRules.ZONE))
                    event.from == ClientStatuses.FORMER -> setKeepUntil(event, null)
                }
            }
        }
    }

    /** Sets (or, for null, removes) `keepUntil` on every file of the client; runs in the firm's transaction. */
    private fun setKeepUntil(
        event: ClientStatusChanged,
        keepUntil: LocalDate?,
    ) {
        val kind = AmlFileKind
        store.reader.ofClient(kind.table, event.firmId, event.clientId, kind.machine.statuses).forEach { row ->
            val current = store.reader.findForUpdate(kind.table, event.firmId, row.id)?.let(store.rows::toModel) ?: return@forEach
            commands.changeIn(kind, Caller.system(event.firmId), current) { opened ->
                opened.data.deepCopy().apply {
                    if (keepUntil == null) remove(kind.KEEP_UNTIL) else put(kind.KEEP_UNTIL, keepUntil.toString())
                }
            }
        }
    }

    /** One pass over at most [limit] files past their retention; returns how many it deleted. */
    fun runOnce(limit: Int): Int {
        val today = LocalDate.ofInstant(clock.instant(), AmlFileRules.ZONE)
        val past = transactions.withoutFirm { ports.found.pastRetention(today, limit) }
        return past.count { transactions.inFirm(it.firmId) { erase(it, today) } }
    }

    private fun erase(
        file: SweptFile,
        today: LocalDate,
    ): Boolean {
        val kind = AmlFileKind
        val current = store.reader.findForUpdate(kind.table, file.firmId, file.id)?.let(store.rows::toModel) ?: return false
        val keepUntil = dateIn(current, kind.KEEP_UNTIL)
        if (keepUntil == null || !keepUntil.isBefore(today)) return false
        store.writer.delete(kind.table, file.firmId, file.id)
        sealed.erase(kind, file.firmId, file.id)
        ports.reminders.deleteFor(file.firmId, file.id)
        ports.history.erase(file.firmId, kind.type, file.id)
        return true
    }
}
