package bg.taxfiller.filing.service

import bg.taxfiller.filing.event.DraftEventRecorder
import bg.taxfiller.filing.repository.DraftPurgeRepository
import bg.taxfiller.filing.repository.WorkspaceErasureRepository
import bg.taxfiller.records.erasure.ErasurePolicy
import bg.taxfiller.records.erasure.ErasureScope
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Service
import java.util.UUID

/**
 * V48 (ADR 0007): the returns of a deleted firm's workspace. Nothing here stands against a deletion. The returns of the
 * managed taxpayers identity named go one by one by the path of a deleted draft ([DraftPurgeRepository.deleteCase] and
 * `case.deleted` in one transaction), so document-service and submission-service delete what they hold of each; then the
 * taxpayer's data key is destroyed. A return of the workspace whose taxpayer was not named is a person's own (they claimed
 * it) and is left to [bg.taxfiller.filing.repository.FilingErasure], which only takes the workspace out of it: when in doubt
 * a return stays. The deletion is not switchable here; identity's `firm.data_erasure` guards the request.
 */
@Service
class FirmErasurePolicy(
    private val workspace: WorkspaceErasureRepository,
    private val drafts: DraftPurgeRepository,
    private val events: DraftEventRecorder,
    private val keys: TaxpayerKeyService,
) : ErasurePolicy {
    private val log = LoggerFactory.getLogger(FirmErasurePolicy::class.java)

    override fun reasonsAgainst(scope: ErasureScope): List<String> = emptyList()

    override fun afterMark(
        scope: ErasureScope,
        workspaceTaxpayers: List<UUID>,
    ) = workspace.remember(scope.requestId, workspaceTaxpayers)

    override fun deleteByHand(
        scope: ErasureScope,
        limit: Int,
    ): Map<String, Int> {
        val taxpayers = workspace.next(scope.requestId, minOf(limit, TAXPAYERS_PER_BATCH))
        val cases = taxpayers.sumOf { delete(scope, it) }
        if (taxpayers.isNotEmpty()) log.info("workspace returns deleted taxpayers={} cases={}", taxpayers.size, cases)
        return mapOf("erased_workspace_taxpayer" to taxpayers.size, "tax_case" to cases)
    }

    /** All returns of one taxpayer in the workspace, then what is left of the taxpayer. */
    private fun delete(
        scope: ErasureScope,
        taxpayerId: UUID,
    ): Int {
        val cases = workspace.casesOf(scope.firmId, taxpayerId).filter { drafts.deleteCase(it.caseId) }
        cases.forEach(events::deleted)
        if (!workspace.hasOtherCases(taxpayerId)) {
            workspace.forgetConsent(taxpayerId)
            keys.shred(taxpayerId, SHRED_REASON)
        }
        workspace.done(scope.requestId, taxpayerId)
        return cases.size
    }

    private companion object {
        /** A taxpayer has a few returns, each with everything hanging off it. */
        const val TAXPAYERS_PER_BATCH = 50

        /** The reason code of the shred in the `audit.crypto` line. */
        const val SHRED_REASON = "firm_deleted"
    }
}
