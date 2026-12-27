package bg.taxfiller.admin.mapper

import bg.taxfiller.admin.model.UsageCount
import bg.taxfiller.admin.model.UsageEvent
import bg.taxfiller.admin.model.UsageMetric
import bg.taxfiller.messaging.CaseEvent
import bg.taxfiller.messaging.CaseEvents
import bg.taxfiller.messaging.EmailDelivery
import bg.taxfiller.messaging.IdentityEvents
import bg.taxfiller.messaging.NotifyEvents
import bg.taxfiller.messaging.ProposalConfirmed
import bg.taxfiller.messaging.UserEvent
import com.fasterxml.jackson.core.JsonProcessingException
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import java.time.Clock
import java.util.UUID

/**
 * Turns the payload of a usage event into counts and drops everything else: user ids, case ids, emails,
 * templates and field values never leave this class. The result carries only the event id (for
 * de-duplication), the time and the counts.
 *
 * document-service's events have no `eventId` or `occurredAt` (contracts/documents): the id is derived from
 * the `Nats-Msg-Id` header (one per document and template set) and the time is the moment of receipt.
 */
class UsageEventMapper(
    private val json: ObjectMapper,
    private val clock: Clock,
    private val readConfidence: Double = READ_CONFIDENCE,
) {
    /** Whether events of [subject] are counted at all; the streams carry others too (`case.answers_changed`). */
    fun counts(subject: String): Boolean = subject in SUBJECTS

    /** Null when the subject is not a usage subject or the payload is malformed; the caller logs it without the payload. */
    fun map(
        subject: String,
        messageId: String?,
        data: ByteArray,
    ): UsageEvent? =
        try {
            when (subject) {
                IdentityEvents.REGISTERED -> user(data, UsageMetric.SIGNUPS)
                IdentityEvents.VERIFIED -> user(data, UsageMetric.VERIFIED)
                CaseEvents.PROPOSAL_CONFIRMED -> proposal(data)
                NotifyEvents.SENT -> email(data, UsageMetric.EMAILS_SENT)
                NotifyEvents.FAILED -> email(data, UsageMetric.EMAILS_FAILED)
                DOCUMENT_EXTRACTED -> scan(messageId, data, ::extractedMetric)
                DOCUMENT_FAILED -> scan(messageId, data) { UsageMetric.SCANS_FAILED }
                else -> CASE_METRICS[subject]?.let { case(data, it) }
            }
        } catch (_: JsonProcessingException) {
            null
        }

    private fun user(
        data: ByteArray,
        metric: UsageMetric,
    ): UsageEvent {
        val event = json.readValue(data, UserEvent::class.java)
        return UsageEvent(event.eventId, event.occurredAt, listOf(UsageCount(metric, null)))
    }

    private fun case(
        data: ByteArray,
        metric: UsageMetric,
    ): UsageEvent {
        val event = json.readValue(data, CaseEvent::class.java)
        return UsageEvent(event.eventId, event.occurredAt, listOf(UsageCount(metric, event.taxYear)))
    }

    private fun proposal(data: ByteArray): UsageEvent {
        val event = json.readValue(data, ProposalConfirmed::class.java)
        val year = event.taxYear
        val counts =
            listOf(
                UsageCount(UsageMetric.PROPOSALS_CONFIRMED, year),
                UsageCount(UsageMetric.FIELDS_CONFIRMED, year, maxOf(event.fieldsTotal, 0).toLong()),
                UsageCount(UsageMetric.FIELDS_CORRECTED, year, event.fieldsCorrected.coerceIn(0, maxOf(event.fieldsTotal, 0)).toLong()),
            )
        return UsageEvent(event.eventId, event.occurredAt, counts.filter { it.amount > 0 })
    }

    private fun email(
        data: ByteArray,
        metric: UsageMetric,
    ): UsageEvent {
        val event = json.readValue(data, EmailDelivery::class.java)
        return UsageEvent(event.eventId, event.occurredAt, listOf(UsageCount(metric, null)))
    }

    private fun scan(
        messageId: String?,
        data: ByteArray,
        metricOf: (JsonNode) -> UsageMetric,
    ): UsageEvent {
        val body = json.readTree(data)
        val id = messageId?.let { UUID.nameUUIDFromBytes(it.toByteArray()) } ?: UUID.randomUUID()
        return UsageEvent(id, clock.instant(), listOf(UsageCount(metricOf(body), null)))
    }

    /** Every field at or above the threshold reads clean; one below it, or one without a confidence, needs review. */
    private fun extractedMetric(body: JsonNode): UsageMetric {
        val clean = body["fields"].orEmpty().all { (it["confidence"]?.asDouble() ?: 0.0) >= readConfidence }
        return if (clean) UsageMetric.SCANS_READ else UsageMetric.SCANS_NEEDS_REVIEW
    }

    private fun JsonNode?.orEmpty(): Iterable<JsonNode> = this?.takeIf { it.isArray } ?: emptyList()

    companion object {
        const val DOCUMENT_STREAM = "DOCUMENT"
        const val DOCUMENT_EXTRACTED = "document.extracted"
        const val DOCUMENT_FAILED = "document.failed"
        const val READ_CONFIDENCE = 0.90

        private val CASE_METRICS =
            mapOf(
                CaseEvents.CREATED to UsageMetric.CASES_STARTED,
                CaseEvents.ANSWERED to UsageMetric.FIRST_ANSWERS,
                CaseEvents.DOCUMENTS_STARTED to UsageMetric.DOCUMENTS_STARTED,
                CaseEvents.REVIEW_OPENED to UsageMetric.REVIEW_OPENED,
                CaseEvents.PREPARED to UsageMetric.PREPARED,
            )
        private val SUBJECTS =
            CASE_METRICS.keys +
                setOf(
                    IdentityEvents.REGISTERED,
                    IdentityEvents.VERIFIED,
                    CaseEvents.PROPOSAL_CONFIRMED,
                    NotifyEvents.SENT,
                    NotifyEvents.FAILED,
                    DOCUMENT_EXTRACTED,
                    DOCUMENT_FAILED,
                )
    }
}
