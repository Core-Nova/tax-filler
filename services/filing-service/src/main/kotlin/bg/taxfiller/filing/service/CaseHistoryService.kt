package bg.taxfiller.filing.service

import bg.taxfiller.filing.model.CaseHistoryEvent
import bg.taxfiller.filing.repository.CaseHistoryRepository
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Permission
import org.springframework.stereotype.Service
import java.util.UUID

/**
 * Read model of a case's history (PV18), every value opened. It has no endpoint: PV19 serves a value-free timeline and
 * comparisons through [CaseVersionService]. The caller must be allowed to see personal data whole:
 * `case.personal.reveal`, the taxpayer in person; anyone else is refused.
 */
@Service
class CaseHistoryService(
    private val access: CaseAccessService,
    private val history: CaseHistoryRepository,
    private val values: SealedHistoryValues,
) {
    /** The events of the case in the order they happened (gap-free sequence numbers from 1). */
    fun events(
        caseId: UUID,
        principal: Principal,
    ): List<CaseHistoryEvent> {
        access.authorize(caseId, principal, Permission.CASE_READ, Permission.CASE_PERSONAL_REVEAL)
        return history.forCase(caseId).map(values::open)
    }
}
