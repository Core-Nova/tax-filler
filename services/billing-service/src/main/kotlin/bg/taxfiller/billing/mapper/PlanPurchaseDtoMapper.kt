package bg.taxfiller.billing.mapper

import bg.taxfiller.billing.dto.MoneyData
import bg.taxfiller.billing.dto.PlanEarlyStartData
import bg.taxfiller.billing.dto.PlanPurchaseData
import bg.taxfiller.billing.dto.PlanPurchaseInput
import bg.taxfiller.billing.dto.PlanPurchaseList
import bg.taxfiller.billing.dto.PlanWithdrawalData
import bg.taxfiller.billing.model.PlanCaller
import bg.taxfiller.billing.model.PlanPurchaseRequest
import bg.taxfiller.billing.model.PlanPurchaseView
import bg.taxfiller.security.Principal
import bg.taxfiller.web.NotFoundException
import java.util.UUID

/** Plan purchases (V14) between the contract's shapes and the service's models. */
class PlanPurchaseDtoMapper {
    /** The account is the token `sub` (an id); the person to audit is `act.sub`, else `sub`. */
    fun caller(principal: Principal): PlanCaller {
        val holder = runCatching { UUID.fromString(principal.subject) }.getOrNull() ?: throw NotFoundException()
        return PlanCaller(holder, principal.auditActor)
    }

    fun request(body: PlanPurchaseInput): PlanPurchaseRequest =
        PlanPurchaseRequest(body.planKey!!, body.expressRequest?.textVersion, body.withdrawalAcknowledgement?.textVersion)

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
                    PlanWithdrawalData(it.statementVersion, it.receivedAt, MoneyData(it.refund.toPlainString(), p.currency))
                },
        )
    }
}
