package bg.taxfiller.conversation.service

import bg.taxfiller.conversation.model.RecordKinds
import bg.taxfiller.records.RecordLifecycle

/**
 * The lifecycles of the record types this service owns (AF52, `GET /v1/record-kinds`): each kind's own state machine
 * and the moves the service makes itself, as the code enforces them, so the BFF's Workflows page keeps no copy.
 */
class RecordKindCatalogue(
    private val kinds: RecordKinds,
) {
    fun lifecycles(): List<RecordLifecycle> = kinds.all.map { it.lifecycle() }
}
