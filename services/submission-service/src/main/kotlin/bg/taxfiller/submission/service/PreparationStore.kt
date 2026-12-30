package bg.taxfiller.submission.service

import bg.taxfiller.submission.entity.PreparationEntity
import bg.taxfiller.submission.repository.CaseErasureRepository
import bg.taxfiller.submission.repository.PreparationRepository
import bg.taxfiller.web.ConflictException
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional

/**
 * Stores a prepared copy unless its version was erased while it was being made ([CaseErasureService]). A transaction of
 * its own: the calls to filing-service happen before it.
 */
@Service
class PreparationStore(
    private val repository: PreparationRepository,
    private val erasures: CaseErasureRepository,
) {
    /** False when a copy of this case and version, or with this key, is already there; 409 `case_changed` when erased. */
    @Transactional
    fun add(entity: PreparationEntity): Boolean {
        erasures.lock(entity.caseId)
        if (erasures.isErased(entity.caseId, entity.caseVersion)) {
            throw ConflictException("case_changed", "Someone else changed this return")
        }
        return repository.insert(entity)
    }
}
