package bg.taxfiller.filing.service

import bg.taxfiller.filing.CaseRepository
import bg.taxfiller.filing.TaxCase
import bg.taxfiller.security.Principal
import bg.taxfiller.web.NotFoundException
import org.springframework.stereotype.Service
import java.util.UUID

/** Loads a case for a caller and checks the caller may do [scope] on it: the owner in person, or a delegate with that scope and year. */
@Service
class CaseAccessService(
    private val cases: CaseRepository,
) {
    /** A case the caller has no relationship to is reported as missing, so its existence is not revealed. */
    fun authorize(
        id: UUID,
        principal: Principal,
        scope: String,
    ): TaxCase {
        val case = cases.find(id) ?: throw NotFoundException("case_not_found")
        if (!principal.mayAct(case.taxpayerId.toString(), scope, case.taxYear)) throw NotFoundException("case_not_found")
        return case
    }
}
