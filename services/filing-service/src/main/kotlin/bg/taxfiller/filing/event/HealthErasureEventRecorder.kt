package bg.taxfiller.filing.event

import bg.taxfiller.filing.model.CaseEventSubjects
import bg.taxfiller.filing.model.CaseHealthDataErased
import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.filing.repository.OutboxRepository
import com.fasterxml.jackson.databind.ObjectMapper
import java.time.Clock
import java.util.UUID

/** Announces that a withdrawn health consent was applied to a return, in the caller's transaction (outbox). */
fun interface HealthErasureEventRecorder {
    /** [preparedBefore] null: the return held no health data, so no prepared copy is to be deleted. */
    fun erased(
        case: TaxCase,
        preparedBefore: Int?,
        documentIds: Set<UUID>,
    )
}

class OutboxHealthErasureEventRecorder(
    private val outbox: OutboxRepository,
    private val json: ObjectMapper,
    private val clock: Clock,
) : HealthErasureEventRecorder {
    override fun erased(
        case: TaxCase,
        preparedBefore: Int?,
        documentIds: Set<UUID>,
    ) {
        val id = UUID.randomUUID()
        val now = clock.instant()
        val payload = CaseHealthDataErased(id, now, case.id, case.taxYear, case.taxpayerId, preparedBefore, documentIds.sorted())
        outbox.add(id, CaseEventSubjects.HEALTH_DATA_ERASED, json.writeValueAsString(payload), now)
    }
}
