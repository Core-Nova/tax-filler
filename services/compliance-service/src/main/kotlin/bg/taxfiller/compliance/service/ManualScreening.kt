package bg.taxfiller.compliance.service

import bg.taxfiller.compliance.model.ScreeningOutcome
import bg.taxfiller.compliance.model.ScreeningProvider
import bg.taxfiller.compliance.model.ScreeningRequest

/**
 * PEP and sanctions screening done by hand: the member who records the `pep` check as done checked the lists
 * themselves and answers for it (`doneBy`). No list is queried; a list provider would replace this bean.
 */
class ManualScreening : ScreeningProvider {
    override fun screen(request: ScreeningRequest): ScreeningOutcome = ScreeningOutcome(METHOD, request.requestedBy)

    companion object {
        const val METHOD = "manual"
    }
}
