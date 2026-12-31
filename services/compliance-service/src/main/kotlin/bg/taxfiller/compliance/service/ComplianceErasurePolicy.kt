package bg.taxfiller.compliance.service

import bg.taxfiller.compliance.repository.AmlFilesReader
import bg.taxfiller.messaging.KeptRecords
import bg.taxfiller.records.erasure.ErasurePolicy
import bg.taxfiller.records.erasure.ErasureReasons
import bg.taxfiller.records.erasure.ErasureScope

/**
 * V48 (ADR 0007), the cautious choice for anti-money-laundering files (`[verify]`: ЗМИП, five years after the relationship
 * ended). A client group of a firm that stays goes only when none of its files is left. A firm that leaves goes, but its
 * files stay sealed until the period of each is over, counted from the deletion where the client was still one. A file
 * somebody holds stops both: a hold can only be lifted by a partner, and there will be none.
 */
class ComplianceErasurePolicy(
    private val files: AmlFilesReader,
    private val retention: RetentionService,
) : ErasurePolicy {
    override fun reasonsAgainst(scope: ErasureScope): List<String> {
        val left = files.left(scope.firmId, scope.clientId)
        return when {
            left.held -> listOf(ErasureReasons.LEGAL_HOLD)
            scope.clientId != null && left.count > 0 -> listOf(ErasureReasons.AML_RETENTION_RUNNING)
            else -> emptyList()
        }
    }

    override fun beforeMark(scope: ErasureScope) {
        if (scope.clientId == null) retention.firmLeaves(scope.firmId, files.idsOf(scope.firmId))
    }

    override fun kept(scope: ErasureScope): List<KeptRecords> {
        val left = files.left(scope.firmId, scope.clientId)
        return if (left.count == 0L) emptyList() else listOf(KeptRecords(AML_RETENTION, left.count, left.keptUntil?.plusDays(1)))
    }

    companion object {
        /** The code of what stays (contract `kept.reason`). */
        const val AML_RETENTION = "aml_retention"
    }
}
