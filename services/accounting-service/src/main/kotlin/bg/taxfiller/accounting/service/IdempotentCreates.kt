package bg.taxfiller.accounting.service

import bg.taxfiller.accounting.model.Caller
import bg.taxfiller.records.IdempotencyStore
import bg.taxfiller.records.StoredAnswer
import java.util.UUID

/** A create's `Idempotency-Key` and the request as sent (only its hash is kept). */
data class CreateRequest(
    val key: UUID,
    val body: String,
)

/**
 * Runs a create once per `Idempotency-Key`: a retry gets the id of what the first request made and changes nothing.
 * Only ids are stored with the key, never a name or an amount.
 */
class IdempotentCreates(
    private val keys: IdempotencyStore,
    private val transactions: FirmTransactions,
) {
    /** The id of the record [work] made, now or at the first request. */
    fun once(
        caller: Caller,
        request: CreateRequest,
        work: () -> UUID,
    ): UUID = many(caller, request) { listOf(work()) }.first()

    /** As [once], for a request that makes several records, or none. */
    fun many(
        caller: Caller,
        request: CreateRequest,
        work: () -> List<UUID>,
    ): List<UUID> =
        transactions.inFirm(caller.firmId) {
            val before = keys.previous(caller.firmId, request.key, request.body)
            if (before != null) {
                before.body
                    .split(',')
                    .filter { it.isNotEmpty() }
                    .map(UUID::fromString)
            } else {
                work().also { ids -> keys.remember(caller.firmId, request.key, request.body, StoredAnswer(CREATED, ids.joinToString(","))) }
            }
        }

    private companion object {
        const val CREATED = 201
    }
}
