package bg.taxfiller.engine.controller

import bg.taxfiller.engine.dto.PaymentResponse
import bg.taxfiller.engine.model.EngineAccess
import bg.taxfiller.engine.rules.RulePacks
import bg.taxfiller.engine.service.PaymentService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.NoPermission
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RestController

/**
 * How the tax of a year's return is paid (AF60): payee, account, payment code, due date, discount and refund text from
 * the pack's `payment.yaml`. Rule pack data only: no case, no user data, so no permission (PV06); a token is required.
 * Behind flag `portal.return_summary` for the caller's `sub` (404 while off).
 */
@RestController
class PaymentController(
    private val service: PaymentService,
    private val packs: RulePacks,
) {
    @GetMapping("/{country}/{year}/payment")
    @NoPermission(EngineAccess.RULE_PACK)
    fun payment(
        @PathVariable country: String,
        @PathVariable year: Int,
        principal: Principal,
    ): PaymentResponse = service.payment(packs.key(country, year), principal.subject)
}
