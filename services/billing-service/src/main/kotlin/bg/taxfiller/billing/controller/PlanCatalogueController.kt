package bg.taxfiller.billing.controller

import bg.taxfiller.billing.dto.PlanOfferList
import bg.taxfiller.billing.dto.PlanTermsTextData
import bg.taxfiller.billing.mapper.PlanPurchaseDtoMapper
import bg.taxfiller.billing.service.PlanPaymentService
import bg.taxfiller.billing.service.PlanPurchaseService
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController

/**
 * The paid plans on offer (V31, flag `billing.withdrawal`): `GET /v1/plans`, what the checkout screen shows before a
 * purchase (price, term, the version of the plan's terms). Read on the caller's own account page, so it takes the same
 * permission as the purchases (`account.manage` on `self`, in person). `takesPayment` tells the screen whether the
 * purchase is then paid on the provider's page.
 */
@RestController
@RequestMapping("/plans")
class PlanCatalogueController(
    private val purchases: PlanPurchaseService,
    private val payments: PlanPaymentService,
    private val mapper: PlanPurchaseDtoMapper,
) {
    @GetMapping
    @Requires("account.manage", resource = ResourceTypes.SELF)
    fun list(): PlanOfferList = mapper.offers(purchases.offers(), payments.takesPayment(), purchases.trader())

    /** V42: the plan's own terms, only at the version it is sold under now (a buyer has theirs in the confirmation). */
    @GetMapping("/{key}/terms/{version}")
    @Requires("account.manage", resource = ResourceTypes.SELF)
    fun terms(
        @PathVariable key: String,
        @PathVariable version: String,
        @RequestParam(required = false) language: String?,
    ): PlanTermsTextData = mapper.terms(purchases.termsOf(key, version), mapper.language(language))
}
