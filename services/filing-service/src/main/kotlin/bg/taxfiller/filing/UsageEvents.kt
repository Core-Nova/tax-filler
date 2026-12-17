package bg.taxfiller.filing

import bg.taxfiller.filing.model.Identifiers
import bg.taxfiller.messaging.AuditEvents
import bg.taxfiller.messaging.CaseEvent
import bg.taxfiller.messaging.CaseEvents
import bg.taxfiller.messaging.CommandPublisher
import bg.taxfiller.messaging.JetStreamCommandPublisher
import bg.taxfiller.messaging.ProposalConfirmed
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.transaction.support.TransactionSynchronization
import org.springframework.transaction.support.TransactionSynchronizationManager
import java.time.Clock
import java.util.UUID

/** How many fields a confirmed proposal held and how many of them the user changed. Counts only. */
data class FieldCounts(
    val total: Int,
    val corrected: Int,
)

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

/** Counts proposed fields against the confirmed ones; neither the values nor the keys leave this object. */
object FieldCorrections {
    /**
     * Fields count when either side has a value: the scanner proposed one, or the user confirmed one.
     * A field is corrected when both sides differ, which includes a value the user added or removed.
     * Proposed values are normalised by their type first, so "12345.6" and "12345.60" are the same.
     */
    fun count(
        proposed: JsonNode,
        confirmed: Map<String, Any>,
        identifiers: Identifiers,
    ): FieldCounts {
        val before = proposedValues(proposed, identifiers)
        val keys = before.keys + confirmed.keys
        val corrected = keys.count { before[it] != confirmed[it] }
        return FieldCounts(keys.size, corrected)
    }

    private fun proposedValues(
        proposed: JsonNode,
        identifiers: Identifiers,
    ): Map<String, Any> {
        val out = LinkedHashMap<String, Any>()
        proposed.forEach { f ->
            val key = f["key"]?.asText() ?: return@forEach
            val raw = f["value"]?.takeIf { !it.isNull }?.let { if (it.isNumber) it.numberValue() else it.asText() }
            if (FieldValues.isBlank(raw)) return@forEach
            out[key] = normalised(f["type"]?.asText(), raw!!, identifiers)
        }
        return out
    }

    private fun normalised(
        type: String?,
        raw: Any,
        identifiers: Identifiers,
    ): Any =
        try {
            if (type == null) raw else FieldValues.normalize(type, raw, identifiers)
        } catch (_: InvalidFieldValue) {
            raw
        }
}

/**
 * Wiring: a lazily connecting publisher on the FILING stream (created if missing, left alone if it exists); the outbox
 * relay also publishes decision records (`audit.decision.v1`), so it makes sure of the AUDIT stream too.
 */
@Configuration
class UsageEventsConfig {
    @Bean
    fun usageClock(): Clock = Clock.systemUTC()

    @Bean(destroyMethod = "close")
    fun caseStreamPublisher(props: FilingProperties): JetStreamCommandPublisher =
        JetStreamCommandPublisher(props.natsUrl, "filing-service-usage", CaseEvents.streamSpec, listOf(AuditEvents.streamSpec))

    @Bean
    fun caseUsageEvents(
        @Qualifier("caseStreamPublisher") publisher: JetStreamCommandPublisher,
        json: ObjectMapper,
        clock: Clock,
    ): CaseUsageEvents = NatsCaseUsageEvents(publisher, json, clock)
}
