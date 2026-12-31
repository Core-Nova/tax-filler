package bg.taxfiller.filing.service

import bg.taxfiller.filing.model.CaseHistoryEvent
import bg.taxfiller.filing.model.DocumentRequest
import bg.taxfiller.filing.repository.CaseHistoryRepository
import bg.taxfiller.filing.repository.DocumentRequestRepository
import org.springframework.stereotype.Service
import java.util.UUID

/** What happened on a case, opened for the owner's data export (V49). The caller has already decided who may see it. */
@Service
class CaseTrail(
    private val history: CaseHistoryRepository,
    private val values: SealedHistoryValues,
    private val requests: DocumentRequestRepository,
) {
    fun history(caseId: UUID): List<CaseHistoryEvent> = history.forCase(caseId).map(values::open)

    fun documentRequests(caseId: UUID): List<DocumentRequest> = requests.forCase(caseId)
}
