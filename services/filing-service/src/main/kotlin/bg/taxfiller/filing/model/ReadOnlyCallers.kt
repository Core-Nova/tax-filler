package bg.taxfiller.filing.model

import bg.taxfiller.filing.TaxCase
import bg.taxfiller.security.Principal
import bg.taxfiller.security.Scopes

/**
 * Which callers may let a read also tidy or cache stored data (PV13b). A break-glass token (claim `bg`) only reads:
 * nothing it calls writes, not even a cache or a history entry. The interview's tidying (obsolete answers, pack
 * version, saved outcome) runs only for the owner in person or a delegate holding `case:write`.
 */
object ReadOnlyCallers {
    fun isBreakGlass(principal: Principal): Boolean = principal.breakGlass != null

    fun mayTidy(
        principal: Principal,
        case: TaxCase,
    ): Boolean =
        when {
            isBreakGlass(principal) -> false
            principal.isDelegated -> Scopes.CASE_WRITE in principal.scopes
            else -> principal.subject == case.taxpayerId.toString()
        }
}
