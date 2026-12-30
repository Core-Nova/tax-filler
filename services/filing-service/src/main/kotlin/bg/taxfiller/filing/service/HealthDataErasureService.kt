package bg.taxfiller.filing.service

import bg.taxfiller.filing.event.HealthErasureEventRecorder
import bg.taxfiller.filing.model.CaseStatus
import bg.taxfiller.filing.model.HealthDataCatalogue
import bg.taxfiller.filing.model.HealthDataKeys
import bg.taxfiller.filing.model.HistoryChange
import bg.taxfiller.filing.model.HistoryKind
import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.filing.repository.CaseRepository
import bg.taxfiller.filing.repository.HealthDataRepository
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Propagation
import org.springframework.transaction.annotation.Transactional
import java.util.UUID

/**
 * Deletes the health data of an account's own cases after the `health_data` consent was withdrawn (V13, Art. 7(3) and
 * 17(1)(b) GDPR): the health answers with their history entries, the children's disability marks and the health details
 * (stored and in the sealed history), the documents of a type the pack marks as health data with their values and
 * history, and the stored computations made with any of it. A case that changed moves to a new version (and back to
 * `in_progress`, as any change does; an abandoned one stays abandoned) with one `answer_cleared` entry `health_data` that
 * carries no value. Each case is announced with `case.health_data_erased` in the same transaction: submission-service
 * deletes its prepared copies and document-service its papers. Idempotent.
 *
 * Left alone [verify]: cases held by an accountant workspace (the firm is a controller of its own), and cases that are
 * being filed, filed or closed (the return as filed is the person's record; owner decision).
 */
@Service
class HealthDataErasureService(
    private val cases: CaseRepository,
    private val health: HealthDataRepository,
    private val details: HealthDetailsRedactor,
    private val catalogue: HealthDataCatalogue,
    private val events: HealthErasureEventRecorder,
) {
    private val log = LoggerFactory.getLogger(HealthDataErasureService::class.java)

    @Transactional(propagation = Propagation.MANDATORY)
    fun erase(userId: UUID) {
        val own = cases.listFor(userId)
        // locked and looked at again: a return filed or taken over by a firm in the meantime stays as it is
        val open = own.filter(::erasable).mapNotNull { cases.lockForUpdate(it.id) }.filter(::erasable)
        val changed = open.count { eraseCase(it, userId) }
        log.info("health data erased user={} cases={} changed={} left={}", userId, open.size, changed, own.size - open.size)
    }

    private fun erasable(case: TaxCase): Boolean = case.workspaceId == null && CaseStatus.fromWire(case.status)?.neverFiled == true

    /** Deletes the health data of one locked case and announces it; true when anything was there. */
    private fun eraseCase(
        case: TaxCase,
        actor: UUID,
    ): Boolean {
        val keys = catalogue.of(case.jurisdiction)
        val documents = health.documentsOfTypes(case.id, keys.documentTypes)
        val held = eraseCurrent(case.id, keys, documents, actor)
        val heldBefore = eraseHistory(case.id, keys, documents + health.documentsOnceOfTypes(case.id, keys.documentTypes))
        val version = if (held) nextVersion(case, actor) else case.version
        val cleanFrom = version.takeIf { held || heldBefore }
        if (cleanFrom != null) health.deleteComputationsBefore(case.id, cleanFrom)
        events.erased(case, cleanFrom, documents)
        return cleanFrom != null
    }

    /** The health data the case holds now; every step runs, whatever the one before found. */
    private fun eraseCurrent(
        caseId: UUID,
        keys: HealthDataKeys,
        documents: Set<UUID>,
        actor: UUID,
    ): Boolean {
        val answers = health.deleteAnswers(caseId, keys.answerKeys) > 0
        val marks = details.redactStored(caseId, keys, actor)
        val papers = documents.count { health.deleteDocument(caseId, it) } > 0
        return answers || marks || papers
    }

    /** The health data earlier versions of the case held, kept in its history. */
    private fun eraseHistory(
        caseId: UUID,
        keys: HealthDataKeys,
        documents: Set<UUID>,
    ): Boolean {
        val answers = health.deleteAnswerHistory(caseId, keys.answerKeys) > 0
        val marks = details.redactHistory(caseId, keys)
        val papers = documents.sumOf { health.deleteDocumentHistory(caseId, it) } > 0
        return answers || marks || papers
    }

    private fun nextVersion(
        case: TaxCase,
        actor: UUID,
    ): Int {
        val abandoned = case.status == CaseStatus.ABANDONED.wire
        val bumped = if (abandoned) cases.bumpAbandonedVersion(case.id) else cases.bumpVersion(case.id, null, actor)
        val version = checkNotNull(bumped) { "the locked case ${case.id} did not take a new version" }
        cases.recordHistory(HistoryChange(case.id, HistoryKind.ANSWER_CLEARED, HISTORY_SUBJECT, actor, version))
        return version
    }

    private companion object {
        /** Subject of the history entry that marks the deletion; no question key and no value. */
        const val HISTORY_SUBJECT = "health_data"
    }
}
