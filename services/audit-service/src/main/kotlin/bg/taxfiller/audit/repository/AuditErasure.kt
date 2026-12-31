package bg.taxfiller.audit.repository

import bg.taxfiller.records.erasure.ErasurePlan
import bg.taxfiller.records.erasure.Stays

/** V48 (ADR 0007): what the deletion of a firm or of one client group does with every table of audit-service: nothing goes. */
object AuditErasure {
    val PLAN =
        ErasurePlan(
            listOf(
                Stays(
                    "decision_record",
                    "who opened what, in ids and codes: evidence for its legal period, append-only and chained; the retention job removes it",
                ),
                Stays("erased_subject", "ids of deleted accounts, no firm in it"),
                Stays("outbox_event", "this service's own answers and confirmations: ids, codes and counts"),
                ErasurePlan.MARK,
                ErasurePlan.FLYWAY,
            ),
        )
}
