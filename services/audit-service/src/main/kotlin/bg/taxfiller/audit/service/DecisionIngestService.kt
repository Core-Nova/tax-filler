package bg.taxfiller.audit.service

import bg.taxfiller.audit.mapper.DecisionEventMapper
import bg.taxfiller.audit.mapper.ParsedDecision
import bg.taxfiller.audit.model.IngestOutcome
import org.slf4j.LoggerFactory

/**
 * Entry point of the `audit.decision.v1` consumer: one message in, at most one row out. A payload that cannot be kept
 * (a schema version below 1, a required field missing) is dropped with a warning naming the reason only; a storing
 * failure throws, so the message is redelivered. Never logs the payload.
 */
class DecisionIngestService(
    private val mapper: DecisionEventMapper,
    private val records: DecisionRecordService,
) {
    private val log = LoggerFactory.getLogger(DecisionIngestService::class.java)

    /** Null when the payload was rejected. */
    fun ingest(data: ByteArray): IngestOutcome? =
        when (val parsed = mapper.parse(data)) {
            is ParsedDecision.Rejected -> {
                log.warn("decision record rejected: {}", parsed.reason)
                null
            }
            is ParsedDecision.Valid -> records.append(parsed.record)
        }
}
