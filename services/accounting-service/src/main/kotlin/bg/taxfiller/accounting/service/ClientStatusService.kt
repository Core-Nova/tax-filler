package bg.taxfiller.accounting.service

import bg.taxfiller.accounting.repository.ClientStatusStore
import bg.taxfiller.messaging.ClientStatusChanged

/** Keeps what practice-service last said about each client group; a repeated or older event changes nothing. */
class ClientStatusService(
    private val statuses: ClientStatusStore,
    private val transactions: FirmTransactions,
) {
    fun changed(event: ClientStatusChanged) {
        transactions.inFirm(event.firmId) { statuses.record(event.firmId, event.clientId, event.to, event.occurredAt) }
    }

    companion object {
        /** practice-service's status of a client group the firm no longer works for. */
        const val FORMER = "former"
    }
}
