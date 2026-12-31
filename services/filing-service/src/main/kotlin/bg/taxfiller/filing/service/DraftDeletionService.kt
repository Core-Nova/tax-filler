package bg.taxfiller.filing.service

import bg.taxfiller.filing.event.DraftEventRecorder
import bg.taxfiller.filing.model.CaseResources
import bg.taxfiller.filing.model.CaseStatus
import bg.taxfiller.filing.model.FeatureFlags
import bg.taxfiller.filing.model.StaleDraft
import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.filing.repository.CaseRepository
import bg.taxfiller.filing.repository.DraftPurgeRepository
import bg.taxfiller.security.Principal
import bg.taxfiller.web.ConflictException
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.ProblemException
import org.slf4j.LoggerFactory
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.util.UUID

/**
 * V49 (Art. 17(1) GDPR): the taxpayer in person deletes one return that is not approved, being filed, filed or closed
 * ([CaseStatus.deletable]), by the same path as the draft purge ([DraftPurgeRepository.deleteCase] and `case.deleted` in
 * one transaction): document-service and submission-service then delete its documents and prepared copies. Document
 * requests go with the case; grants are per person and year (identity-service) and stay. A return a workspace holds is
 * the firm's, a controller of its own, and is refused. The row lock makes a concurrent change or second deletion wait;
 * deleting again finds no case (404) and announces nothing. Behind the flag `privacy.draft_delete` (off: 404).
 */
@Service
class DraftDeletionService(
    private val access: CaseAccessService,
    private val cases: CaseRepository,
    private val drafts: DraftPurgeRepository,
    private val events: DraftEventRecorder,
    private val flags: FeatureFlags,
) {
    private val log = LoggerFactory.getLogger(DraftDeletionService::class.java)

    /** [expectedVersion] is the caller's `If-Match`; null skips the check. */
    @Transactional
    fun delete(
        caseId: UUID,
        expectedVersion: Int?,
        principal: Principal,
    ) {
        if (!flags.enabled(FeatureFlags.DRAFT_DELETE, principal.subject)) throw NotFoundException()
        access.authorizeDeletion(caseId, principal)
        val case = cases.lockForUpdate(caseId) ?: throw NotFoundException(CaseResources.CASE_NOT_FOUND)
        if (expectedVersion != null && case.version != expectedVersion) {
            throw ConflictException("case_changed", "Someone else changed this return")
        }
        requireDeletable(case)
        drafts.deleteCase(case.id)
        events.deleted(StaleDraft(case.id, case.taxpayerId, case.taxYear, case.updatedAt))
        log.info("draft deleted by its owner case={} taxpayer={}", case.id, case.taxpayerId)
    }

    private fun requireDeletable(case: TaxCase) {
        if (case.workspaceId != null) {
            throw ConflictException("case_held_by_workspace", "An accountant's workspace holds this return")
        }
        if (CaseStatus.fromWire(case.status)?.deletable != true) {
            throw ProblemException(
                HttpStatus.CONFLICT,
                "case_not_deletable",
                "This return can no longer be deleted",
                "status=${case.status}",
            )
        }
    }
}
