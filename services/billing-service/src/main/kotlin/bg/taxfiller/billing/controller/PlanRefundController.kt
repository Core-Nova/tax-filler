package bg.taxfiller.billing.controller

import bg.taxfiller.billing.dto.PlanPurchaseData
import bg.taxfiller.billing.dto.PlanRefundPaymentInput
import bg.taxfiller.billing.dto.StaffPlanPurchasePage
import bg.taxfiller.billing.mapper.PlanPurchaseDtoMapper
import bg.taxfiller.billing.model.RecordQuery
import bg.taxfiller.billing.service.PlanRefundQueryService
import bg.taxfiller.billing.service.PlanRefundService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import jakarta.validation.Valid
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/**
 * Staff record that a withdrawal's refund was paid back by hand (V37) and read what they need for it (V40): one
 * account's purchases and every account's refunds still waiting. `plans.refunds` (ADMIN, second factor, the admin
 * client), a decision record for every request; the purchase keeps who recorded a payment (`act.sub`, else `sub`).
 * Behind `billing.withdrawal` (`PlanWithdrawalFlagGate`; targeting key the account in the path, on the waiting list the
 * caller).
 */
@RestController
class PlanRefundController(
    private val refunds: PlanRefundService,
    private val queries: PlanRefundQueryService,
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

    @GetMapping("/admin/accounts/{accountId}/plan-purchases")
    @Requires("plans.refunds", resource = ResourceTypes.PLATFORM)
    fun ofAccount(
        @PathVariable accountId: UUID,
        @RequestParam(required = false) limit: Int?,
        @RequestParam(required = false) cursor: String?,
    ): StaffPlanPurchasePage = mapper.staffPage(queries.ofAccount(accountId, cursor, limit ?: RecordQuery.DEFAULT_LIMIT))

    @GetMapping("/admin/plan-refunds")
    @Requires("plans.refunds", resource = ResourceTypes.PLATFORM)
    fun waiting(
        @RequestParam(required = false) limit: Int?,
        @RequestParam(required = false) cursor: String?,
    ): StaffPlanPurchasePage = mapper.staffPage(queries.waiting(cursor, limit ?: RecordQuery.DEFAULT_LIMIT))
}
