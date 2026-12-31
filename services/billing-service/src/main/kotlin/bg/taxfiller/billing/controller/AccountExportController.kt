package bg.taxfiller.billing.controller

import bg.taxfiller.billing.dto.PlanExportData
import bg.taxfiller.billing.mapper.PlanPurchaseDtoMapper
import bg.taxfiller.billing.service.PlanPurchaseService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import jakarta.servlet.http.HttpServletResponse
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RestController

/**
 * "Export my data" (M14, V49; contracts/events/export.md): every paid plan purchase of the caller (the token `sub`, in
 * person) with its early start, payment, withdrawal and refund, never who among staff settled a refund. Behind no flag:
 * what is stored is the person's whether the plan screens are shown or not. Never cached.
 */
@RestController
class AccountExportController(
    private val purchases: PlanPurchaseService,
    private val mapper: PlanPurchaseDtoMapper,
) {
    @GetMapping("/users/me/export")
    @Requires("account.export", resource = ResourceTypes.SELF)
    fun export(
        principal: Principal,
        response: HttpServletResponse,
    ): PlanExportData {
        response.setHeader("Cache-Control", "no-store")
        return PlanExportData(purchases.export(mapper.caller(principal)).map(mapper::purchase))
    }
}
