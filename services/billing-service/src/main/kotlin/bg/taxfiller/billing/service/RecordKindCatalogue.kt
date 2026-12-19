package bg.taxfiller.billing.service

import bg.taxfiller.billing.model.RecordKinds
import bg.taxfiller.records.RecordLifecycle

/**
 * The lifecycles of the record types this service owns (AF52, `GET /v1/record-kinds`): each kind's state machine as
 * the code enforces it, so the BFF's Workflows page keeps no copy.
 */
class RecordKindCatalogue(
    private val kinds: RecordKinds,
) {
    fun lifecycles(): List<RecordLifecycle> = kinds.all.map { it.lifecycle() }
}
