package bg.taxfiller.billing.controller

import bg.taxfiller.billing.dto.PlanPurchaseData
import bg.taxfiller.billing.dto.PlanRefundPaymentInput
import bg.taxfiller.billing.mapper.PlanPurchaseDtoMapper
import bg.taxfiller.billing.service.PlanRefundService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import jakarta.validation.Valid
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/**
 * Staff record that a withdrawal's refund was paid back by hand (V37): `plans.refunds` (ADMIN, second factor, the admin
 * client), a decision record for every request; the purchase keeps who recorded it (`act.sub`, else `sub`). Behind
 * `billing.withdrawal` (targeting key: the account in the path, `PlanWithdrawalFlagGate`).
 */
@RestController
class PlanRefundController(
    private val refunds: PlanRefundService,
    private val mapper: PlanPurchaseDtoMapper,
) {
    @PostMapping("/admin/accounts/{accountId}/plan-purchases/{id}/refund-payment")
    @Requires("plans.refunds", resource = ResourceTypes.PLATFORM)
    fun recordPaid(
        principal: Principal,
        @PathVariable accountId: UUID,
        @PathVariable id: UUID,
        @Valid @RequestBody body: PlanRefundPaymentInput,
    ): PlanPurchaseData = mapper.purchase(refunds.markPaid(accountId, id, body.reference!!, principal.auditActor))
}
