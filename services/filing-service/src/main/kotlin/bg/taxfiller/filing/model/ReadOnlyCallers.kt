package bg.taxfiller.filing.model

import bg.taxfiller.filing.TaxCase
import bg.taxfiller.security.Principal
import bg.taxfiller.security.Scopes

/**
 * Which callers may let a read also tidy or cache stored data (PV13b). A break-glass token (claim `bg`) only reads:
 * nothing it calls writes, not even a cache or a history entry. The interview's tidying (obsolete answers, pack
 * version, saved outcome) runs only for the owner in person or a delegate holding `case:write`, and never on a case whose
 * data is frozen (PV20: being filed, filed, closed or abandoned; a filed return is read exactly as it was filed).
 */
object ReadOnlyCallers {
    fun isBreakGlass(principal: Principal): Boolean = principal.breakGlass != null

    /** PV20: the data of a case being filed, filed, closed or abandoned never changes, not even by a read that tidies. */
    fun isFrozen(case: TaxCase): Boolean = CaseStatus.fromWire(case.status)?.dataEditable == false

    fun mayTidy(
        principal: Principal,
        case: TaxCase,
    ): Boolean =
        when {
            isBreakGlass(principal) -> false
            isFrozen(case) -> false
            principal.isDelegated -> Scopes.CASE_WRITE in principal.scopes
            else -> principal.subject == case.taxpayerId.toString()
        }
}
