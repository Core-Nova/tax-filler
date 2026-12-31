package bg.taxfiller.billing.controller

import bg.taxfiller.billing.dto.CheckoutLink
import bg.taxfiller.billing.dto.PlanClosingCheck
import bg.taxfiller.billing.dto.PlanConfirmationData
import bg.taxfiller.billing.dto.PlanPurchaseData
import bg.taxfiller.billing.dto.PlanPurchaseInput
import bg.taxfiller.billing.dto.PlanPurchaseList
import bg.taxfiller.billing.dto.PlanWithdrawalInput
import bg.taxfiller.billing.mapper.PlanPurchaseDtoMapper
import bg.taxfiller.billing.service.PlanConfirmations
import bg.taxfiller.billing.service.PlanEndingService
import bg.taxfiller.billing.service.PlanPaymentService
import bg.taxfiller.billing.service.PlanPurchaseService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import jakarta.validation.Valid
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/**
 * A person's paid plans and the function to withdraw from the contract (V14, flag `billing.withdrawal`):
 * `/v1/plan-purchases`. Everything is the caller's own account (`account.manage` on `self`, in person; the account
 * is the token `sub`); a purchase of another account is 404.
 */
@RestController
@RequestMapping("/plan-purchases")
class PlanPurchaseController(
    private val purchases: PlanPurchaseService,
    private val payments: PlanPaymentService,
    private val endings: PlanEndingService,
    private val confirmations: PlanConfirmations,
    private val records: RecordEndpoints,
    private val mapper: PlanPurchaseDtoMapper,
) {
    @GetMapping
    @Requires("account.manage", resource = ResourceTypes.SELF)
    fun list(principal: Principal): PlanPurchaseList = mapper.list(purchases.list(mapper.caller(principal)))

    @PostMapping
    @Requires("account.manage", resource = ResourceTypes.SELF)
    fun purchase(
        principal: Principal,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @Valid @RequestBody body: PlanPurchaseInput,
    ): ResponseEntity<PlanPurchaseData> {
        val view = purchases.purchase(mapper.caller(principal), mapper.request(body), records.key(idempotencyKey))
        return ResponseEntity.status(HttpStatus.CREATED).body(mapper.purchase(view))
    }

    /** V31: the payment provider's page to pay the purchase's price on (only while a provider takes plan payments). */
    @PostMapping("/{id}/checkout")
    @Requires("account.manage", resource = ResourceTypes.SELF)
    fun checkout(
        principal: Principal,
        @PathVariable id: UUID,
    ): CheckoutLink = mapper.checkout(payments.checkout(mapper.caller(principal), id))

    /** V42: what still runs or is owed, for the account screen before the account is deleted. */
    @GetMapping("/closing-check")
    @Requires("account.manage", resource = ResourceTypes.SELF)
    fun closingCheck(principal: Principal): PlanClosingCheck = mapper.closing(endings.closings(mapper.caller(principal)))

    /** V42: the full confirmation of the contract, as stored when it was made. */
    @GetMapping("/{id}/confirmation")
    @Requires("account.manage", resource = ResourceTypes.SELF)
    fun confirmation(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestParam(required = false) language: String?,
    ): PlanConfirmationData {
        val wanted = mapper.language(language)
        return mapper.confirmation(confirmations.of(mapper.caller(principal), id), wanted)
    }

    /** V42: ends the contract now, apart from the right of withdrawal; ending it again answers the first ending. */
    @PostMapping("/{id}/termination")
    @Requires("account.manage", resource = ResourceTypes.SELF)
    fun end(
        principal: Principal,
        @PathVariable id: UUID,
    ): PlanPurchaseData = mapper.purchase(endings.end(mapper.caller(principal), id))

    /** The withdrawal statement, sent online ("Withdraw from the contract here"); sending it again answers the first one. */
    @PostMapping("/{id}/withdrawal")
    @Requires("account.manage", resource = ResourceTypes.SELF)
    fun withdraw(
        principal: Principal,
        @PathVariable id: UUID,
        @Valid @RequestBody body: PlanWithdrawalInput,
    ): PlanPurchaseData = mapper.purchase(purchases.withdraw(mapper.caller(principal), id, mapper.statement(body)))
}
