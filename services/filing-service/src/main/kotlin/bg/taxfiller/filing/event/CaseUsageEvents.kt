package bg.taxfiller.filing.event

import bg.taxfiller.filing.model.FieldCounts
import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.messaging.CaseEvent
import bg.taxfiller.messaging.CaseEvents
import bg.taxfiller.messaging.CommandPublisher
import bg.taxfiller.messaging.ProposalConfirmed
import com.fasterxml.jackson.databind.ObjectMapper
import org.slf4j.LoggerFactory
import org.springframework.transaction.support.TransactionSynchronization
import org.springframework.transaction.support.TransactionSynchronizationManager
import java.time.Clock
import java.util.UUID

/** Case events for the usage counters (`contracts/events/usage.md`); `case.created` goes through the outbox. Ids, year and counts only. */
interface CaseUsageEvents {
    /** Call only for the first answer of a case. */
    fun answered(case: TaxCase)

    /** Call only for the first confirmed or typed document of a case. */
    fun documentsStarted(case: TaxCase)

    fun proposalConfirmed(
        case: TaxCase,
        docType: String,
        counts: FieldCounts,
    )
}

/**
 * Publishes on the FILING stream after the surrounding transaction commits, so a rolled-back request
 * announces nothing. A failed publish is logged without personal data and never fails the request.
 */
class NatsCaseUsageEvents(
    private val publisher: CommandPublisher,
    private val json: ObjectMapper,
    private val clock: Clock,
) : CaseUsageEvents {
    private val log = LoggerFactory.getLogger(NatsCaseUsageEvents::class.java)

    override fun answered(case: TaxCase) = simple(CaseEvents.ANSWERED, case)

    override fun documentsStarted(case: TaxCase) = simple(CaseEvents.DOCUMENTS_STARTED, case)

    override fun proposalConfirmed(
        case: TaxCase,
        docType: String,
        counts: FieldCounts,
    ) {
        val event = ProposalConfirmed(UUID.randomUUID(), clock.instant(), case.id, case.taxYear, docType, counts.total, counts.corrected)
        afterCommit { publish(CaseEvents.PROPOSAL_CONFIRMED, event.eventId, event) }
    }

    private fun simple(
        subject: String,
        case: TaxCase,
    ) {
        val event = CaseEvent(UUID.randomUUID(), clock.instant(), case.id, case.taxYear)
        afterCommit { publish(subject, event.eventId, event) }
    }

    private fun afterCommit(action: () -> Unit) {
        if (!TransactionSynchronizationManager.isSynchronizationActive()) {
            action()
            return
        }
        TransactionSynchronizationManager.registerSynchronization(
            object : TransactionSynchronization {
                override fun afterCommit() = action()
            },
        )
    }

    private fun publish(
        subject: String,
        eventId: UUID,
        payload: Any,
    ) {
        try {
            publisher.publish(subject, eventId.toString(), json.writeValueAsBytes(payload))
        } catch (e: Exception) {
            log.warn("usage event not published subject={} error={}", subject, e.javaClass.simpleName)
        }
    }
}
