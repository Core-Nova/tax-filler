package bg.taxfiller.billing.mapper

import bg.taxfiller.billing.dto.CheckoutLink
import bg.taxfiller.billing.dto.MoneyData
import bg.taxfiller.billing.dto.PlanClosingCheck
import bg.taxfiller.billing.dto.PlanClosingItem
import bg.taxfiller.billing.dto.PlanConfirmationData
import bg.taxfiller.billing.dto.PlanEarlyStartData
import bg.taxfiller.billing.dto.PlanEndingData
import bg.taxfiller.billing.dto.PlanOfferData
import bg.taxfiller.billing.dto.PlanOfferList
import bg.taxfiller.billing.dto.PlanOfferTextsData
import bg.taxfiller.billing.dto.PlanPaymentData
import bg.taxfiller.billing.dto.PlanPerformanceData
import bg.taxfiller.billing.dto.PlanPerformanceList
import bg.taxfiller.billing.dto.PlanPurchaseData
import bg.taxfiller.billing.dto.PlanPurchaseInput
import bg.taxfiller.billing.dto.PlanPurchaseList
import bg.taxfiller.billing.dto.PlanTermsTextData
import bg.taxfiller.billing.dto.PlanTraderData
import bg.taxfiller.billing.dto.PlanWithdrawalData
import bg.taxfiller.billing.dto.PlanWithdrawalInput
import bg.taxfiller.billing.dto.PreparedReturnInput
import bg.taxfiller.billing.dto.StaffPlanPurchaseData
import bg.taxfiller.billing.dto.StaffPlanPurchasePage
import bg.taxfiller.billing.model.CheckoutLinkView
import bg.taxfiller.billing.model.PlanCaller
import bg.taxfiller.billing.model.PlanClosing
import bg.taxfiller.billing.model.PlanConfirmation
import bg.taxfiller.billing.model.PlanLanguages
import bg.taxfiller.billing.model.PlanOffer
import bg.taxfiller.billing.model.PlanPurchase
import bg.taxfiller.billing.model.PlanPurchaseRequest
import bg.taxfiller.billing.model.PlanPurchaseView
import bg.taxfiller.billing.model.PreparedReturn
import bg.taxfiller.billing.model.StaffPurchasePage
import bg.taxfiller.billing.model.TraderDetails
import bg.taxfiller.billing.model.ValidationFailedException
import bg.taxfiller.billing.model.WithdrawalStatement
import bg.taxfiller.security.Principal
import bg.taxfiller.web.NotFoundException
import java.util.UUID

/** Plan purchases (V14) and the plan catalogue (V31) between the contract's shapes and the service's models. */
class PlanPurchaseDtoMapper {
    /** The account is the token `sub` (an id); the person to audit is `act.sub`, else `sub`. */
    fun caller(principal: Principal): PlanCaller {
        val holder = runCatching { UUID.fromString(principal.subject) }.getOrNull() ?: throw NotFoundException()
        return PlanCaller(holder, principal.auditActor)
    }

    fun request(body: PlanPurchaseInput): PlanPurchaseRequest =
        PlanPurchaseRequest(
            body.planKey!!,
            body.expressRequest?.textVersion,
            body.withdrawalAcknowledgement?.textVersion,
            body.termsVersion,
            body.taxYear,
            body.country,
        )

    fun statement(body: PlanWithdrawalInput): WithdrawalStatement = WithdrawalStatement(body.statementVersion!!, body.consumerName)

    fun list(views: List<PlanPurchaseView>): PlanPurchaseList = PlanPurchaseList(views.map(::purchase))

    fun purchase(view: PlanPurchaseView): PlanPurchaseData {
        val p = view.purchase
        return PlanPurchaseData(
            id = p.id,
            planKey = p.planKey,
            price = MoneyData(p.price.toPlainString(), p.currency),
            status = p.status,
            concludedAt = p.concludedAt,
            withdrawalEndsAt = p.withdrawalEndsAt,
            serviceStartsAt = p.serviceStartsAt,
            canWithdraw = view.canWithdraw,
            earlyStart =
                p.earlyStart?.let { PlanEarlyStartData(it.requestVersion, it.requestedAt, it.acknowledgementVersion, it.acknowledgedAt) },
            withdrawal =
                p.withdrawal?.let {
                    PlanWithdrawalData(
                        it.statementVersion,
                        it.receivedAt,
                        MoneyData(it.refund.toPlainString(), p.currency),
                        it.refundState?.status,
                        it.refundState?.paidAt,
                    )
                },
            termsVersion = p.termsVersion,
            performedAt = view.performedAt,
            payment = p.payment?.let { PlanPaymentData(it.status, it.paidAt) },
            type = p.type.code,
            taxYear = p.coveredReturn?.taxYear,
            country = p.coveredReturn?.country,
            canEnd = view.canEnd,
            ending =
                p.ending?.let {
                    val refund = MoneyData(it.refund.toPlainString(), p.currency)
                    PlanEndingData(it.at, refund, it.refundState?.status, it.refundState?.paidAt)
                },
        )
    }

    /**
     * The answer to a service call that marked [view] performed (V37): when, and whether that ended the right of
     * withdrawal (it does only after an early start, once the moment of full performance has come).
     */
    fun performance(view: PlanPurchaseView): PlanPerformanceData {
        val p = view.purchase
        val performedAt = checkNotNull(view.performedAt ?: p.performedAt) { "a purchase marked performed has its time" }
        return PlanPerformanceData(p.id, performedAt, p.earlyStart != null && view.performedAt != null)
    }

    /** V40: the prepared return of [body] (checked by bean validation). */
    fun preparedReturn(body: PreparedReturnInput): PreparedReturn = PreparedReturn(body.taxYear!!, body.country!!, body.preparedAt!!)

    /** V40: the purchases a prepared return marked performed, each as [performance] answers it. */
    fun performances(views: List<PlanPurchaseView>): PlanPerformanceList = PlanPerformanceList(views.map(::performance))

    /** V40: one page of purchases for staff, each as [staff] answers it. */
    fun staffPage(page: StaffPurchasePage): StaffPlanPurchasePage = StaffPlanPurchasePage(page.items.map(::staff), page.nextCursor)

    /** V40: a purchase as staff see it: ids, amounts with the currency, dates and statuses. */
    fun staff(p: PlanPurchase): StaffPlanPurchaseData {
        val refund = p.refund?.takeIf { it.signum() > 0 }
        val state = p.refundState
        return StaffPlanPurchaseData(
            id = p.id,
            accountId = p.holderId,
            planKey = p.planKey,
            price = MoneyData(p.price.toPlainString(), p.currency),
            status = p.status,
            concludedAt = p.concludedAt,
            withdrawnAt = p.withdrawal?.receivedAt,
            endedAt = p.ending?.at,
            refund = refund?.let { MoneyData(it.toPlainString(), p.currency) },
            refundStatus = state?.status,
            refundPaidAt = state?.paidAt,
            refundReference = state?.reference,
        )
    }

    /** V31: where to pay a purchase's price, as the contract's `CheckoutLink`. */
    fun checkout(link: CheckoutLinkView): CheckoutLink =
        CheckoutLink(MoneyData(link.amount.setScale(2).toPlainString(), link.currency), link.checkoutUrl)

    fun offers(
        offers: List<PlanOffer>,
        takesPayment: Boolean,
        trader: TraderDetails?,
    ): PlanOfferList =
        PlanOfferList(
            offers.map(::offer),
            takesPayment,
            trader?.takeIf { offers.isNotEmpty() }?.let {
                PlanTraderData(it.name, it.address, it.registrationNumber, it.email, it.phone, it.vatNumber)
            },
        )

    /** The configured price is the final one with VAT, and no plan renews (the catalogue is refused otherwise). */
    private fun offer(offer: PlanOffer): PlanOfferData =
        PlanOfferData(
            offer.key,
            MoneyData(offer.price.setScale(2).toPlainString(), offer.currency),
            offer.termDays,
            offer.termsVersion,
            offer.type.code,
            renews = false,
            priceIncludesVat = true,
            texts = offer.texts.mapValues { (_, t) -> PlanOfferTextsData(t.name, t.includes, t.vatStatement, t.termStatement) },
        )

    /** V42: one of the two languages, Bulgarian unless asked for another; anything else is 400. */
    fun language(asked: String?): String =
        (asked ?: PlanLanguages.BG).also { if (it !in PlanLanguages.ALL) throw ValidationFailedException("language", "invalid") }

    fun terms(
        offer: PlanOffer,
        language: String,
    ): PlanTermsTextData = PlanTermsTextData(offer.key, offer.termsVersion, language, offer.texts.getValue(language).terms)

    fun confirmation(
        stored: PlanConfirmation,
        language: String,
    ): PlanConfirmationData =
        PlanConfirmationData(
            stored.purchaseId,
            stored.createdAt,
            language,
            "contract-${stored.purchaseId}-$language.txt",
            stored.texts.getValue(language),
        )

    fun closing(closings: List<PlanClosing>): PlanClosingCheck =
        PlanClosingCheck(
            closings.map {
                val currency = it.purchase.currency
                PlanClosingItem(
                    it.purchase.id,
                    it.purchase.planKey,
                    it.purchase.status,
                    it.canWithdraw,
                    it.canEnd,
                    it.purchase.withdrawalEndsAt,
                    it.refundIfWithdrawn?.let { refund -> MoneyData(refund.toPlainString(), currency) },
                    it.refundIfEnded?.let { refund -> MoneyData(refund.toPlainString(), currency) },
                    it.refundWaiting,
                )
            },
            activePlans = closings.any { it.canEnd || it.canWithdraw },
            refundWaiting = closings.any { it.refundWaiting },
        )
}
