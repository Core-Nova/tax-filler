package bg.taxfiller.filing.event

import bg.taxfiller.filing.model.CaseDraftExpiring
import bg.taxfiller.filing.model.CaseEventSubjects
import bg.taxfiller.filing.model.StaleDraft
import bg.taxfiller.filing.repository.OutboxRepository
import bg.taxfiller.messaging.CaseEvent
import com.fasterxml.jackson.databind.ObjectMapper
import java.time.Clock
import java.time.LocalDate
import java.util.UUID

/**
 * V17: the events of the draft purge, written to the outbox in the caller's transaction (a rolled-back claim or deletion
 * announces nothing): `case.draft_expiring` when the owner is warned, `case.deleted` when the return is deleted
 * (also by its owner, V49).
 */
interface DraftEventRecorder {
    fun expiring(
        draft: StaleDraft,
        deleteOn: LocalDate,
    )

    fun deleted(draft: StaleDraft)
}

class OutboxDraftEventRecorder(
    private val outbox: OutboxRepository,
    private val json: ObjectMapper,
    private val clock: Clock,
) : DraftEventRecorder {
    override fun expiring(
        draft: StaleDraft,
        deleteOn: LocalDate,
    ) {
        val id = UUID.randomUUID()
        val payload = CaseDraftExpiring(id, clock.instant(), draft.caseId, draft.taxYear, draft.taxpayerId, deleteOn)
        outbox.add(id, CaseEventSubjects.DRAFT_EXPIRING, json.writeValueAsString(payload), clock.instant())
    }

    /** The usage payload, as `case.created` of a personal case (neither the purge nor its owner deletes a workspace's case). */
    override fun deleted(draft: StaleDraft) {
        val id = UUID.randomUUID()
        val payload = CaseEvent(id, clock.instant(), draft.caseId, draft.taxYear)
        outbox.add(id, CaseEventSubjects.DELETED, json.writeValueAsString(payload), clock.instant())
    }
}
