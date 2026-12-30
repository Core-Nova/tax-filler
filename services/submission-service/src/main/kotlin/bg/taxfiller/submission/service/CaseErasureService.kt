package bg.taxfiller.submission.service

import bg.taxfiller.submission.model.CaseErasure
import bg.taxfiller.submission.repository.CaseErasureRepository
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock

/**
 * Deletes the prepared copies of a return that filing-service deleted, or whose health data it deleted after a withdrawn
 * consent. The PDF is rendered from the copy on each download, so it goes with it. Idempotent: a repeat finds nothing.
 */
@Service
class CaseErasureService(
    private val erasures: CaseErasureRepository,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(CaseErasureService::class.java)

    @Transactional
    fun erase(erasure: CaseErasure) {
        erasures.lock(erasure.caseId)
        erasures.markErased(erasure, clock.instant())
        val removed = erasures.deletePreparations(erasure)
        log.info("prepared copies erased case={} preparations={}", erasure.caseId, removed)
    }
}
