package bg.taxfiller.billing.controller

import bg.taxfiller.billing.dto.PlanPerformanceData
import bg.taxfiller.billing.dto.PlanPerformanceList
import bg.taxfiller.billing.dto.PreparedReturnInput
import bg.taxfiller.billing.mapper.PlanPurchaseDtoMapper
import bg.taxfiller.billing.service.PlanPurchaseService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.Scopes
import bg.taxfiller.security.authz.NoPermission
import bg.taxfiller.security.authz.ServiceCall
import jakarta.validation.Valid
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/**
 * For filing-service only (V37, P06): the service that delivers what a person's paid plan covers marks it performed in
 * full, which after an early start ends the right of withdrawal (ЗЗП чл. 57, т. 1 `[verify]`). The calling client (the
 * token `sub`, a client id) is kept as `performed_by`. Behind `billing.withdrawal` (targeting key: the account in the
 * path, `PlanWithdrawalFlagGate`). Not routed by the gateway.
 *
 * V40: filing-service does not know which purchase covers a return, so it says "this account's return was prepared"
 * and billing marks the purchases that cover it (`PlanPurchaseService.markCovering`); same scope and gate.
 */
@RestController
class PlanPerformanceController(
    private val purchases: PlanPurchaseService,
    private val mapper: PlanPurchaseDtoMapper,
) {
    @PostMapping("/internal/accounts/{accountId}/plan-purchases/{id}/performance")
    @NoPermission("services only: a client-credentials token with the scope plan-performance:write")
    @ServiceCall(scope = Scopes.PLAN_PERFORMANCE_WRITE)
    fun markPerformed(
        principal: Principal,
        @PathVariable accountId: UUID,
        @PathVariable id: UUID,
    ): PlanPerformanceData = mapper.performance(purchases.markPerformed(accountId, id, principal.subject))

    @PostMapping("/internal/accounts/{accountId}/plan-purchases/performance")
    @NoPermission("services only: a client-credentials token with the scope plan-performance:write")
    @ServiceCall(scope = Scopes.PLAN_PERFORMANCE_WRITE)
    fun markCovering(
        principal: Principal,
        @PathVariable accountId: UUID,
        @Valid @RequestBody body: PreparedReturnInput,
    ): PlanPerformanceList = mapper.performances(purchases.markCovering(accountId, mapper.preparedReturn(body), principal.subject))
}
