package bg.taxfiller.audit.event

import bg.taxfiller.audit.service.DecisionRecordService
import bg.taxfiller.security.authz.DecisionRecord
import bg.taxfiller.security.authz.DecisionRecorder

/**
 * audit-service's own access decisions go straight into its trail, in a transaction of their own, instead of through
 * an outbox and the AUDIT stream: there is no relay to run and no message comes back to this service. No loop: storing
 * a record makes no decision. A failure throws, so a staff request is refused with 503 `audit_unavailable` (libs/web).
 * An owner reading their own list is sampled like everywhere else (`owner-read-sample-rate`, default 0: not kept).
 */
class LocalDecisionRecorder(
    private val records: DecisionRecordService,
) : DecisionRecorder {
    override fun record(record: DecisionRecord) {
        records.append(record)
    }
}
