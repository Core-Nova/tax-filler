package bg.taxfiller.messaging

import bg.taxfiller.security.authz.DecisionRecord
import bg.taxfiller.security.authz.DecisionRecorder
import bg.taxfiller.security.authz.DecisionRecords
import java.time.Duration
import java.time.Instant
import java.util.UUID

/** Audit events (contracts/events/audit.md): every access decision as `audit.decision.v1` on stream `AUDIT`. */
object AuditEvents {
    const val STREAM = "AUDIT"
    const val DECISION = "audit.decision.v1"

    /** Longer than the other streams, so audit-service (durable `audit-service-decisions`) can catch up after an outage. */
    val RETENTION: Duration = Duration.ofDays(30)

    val streamSpec = StreamSpec(STREAM, listOf("audit.>"), RETENTION)
}

/**
 * Writes decision records to the service's transactional outbox; the relay publishes them with the decision id as the
 * message id. An allow joins the caller's transaction when there is one (a rolled-back change announces nothing; the
 * check before a handler runs has none and commits at once). A deny has no business transaction to join and is often
 * followed by a rollback, so it is written in a transaction of its own ([ownTransaction] must start a new one, e.g.
 * Spring's `REQUIRES_NEW`). Throws when the row cannot be written.
 */
class OutboxDecisionRecorder(
    private val outbox: OutboxWriter,
    private val ownTransaction: TransactionRunner,
) : DecisionRecorder {
    override fun record(record: DecisionRecord) {
        if (record.allowed) {
            add(record)
        } else {
            ownTransaction.inTransaction { add(record) }
        }
    }

    private fun add(record: DecisionRecord) {
        outbox.add(UUID.fromString(record.decisionId), AuditEvents.DECISION, DecisionRecords.toJson(record), Instant.parse(record.time))
    }
}
