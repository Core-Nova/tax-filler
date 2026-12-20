package bg.taxfiller.billing.service

import bg.taxfiller.billing.event.PlanEventRecorder
import bg.taxfiller.billing.model.EarlyStart
import bg.taxfiller.billing.model.FieldProblem
import bg.taxfiller.billing.model.PlanCaller
import bg.taxfiller.billing.model.PlanOffer
import bg.taxfiller.billing.model.PlanPurchase
import bg.taxfiller.billing.model.PlanPurchaseRequest
import bg.taxfiller.billing.model.PlanPurchaseStore
import bg.taxfiller.billing.model.PlanPurchaseView
import bg.taxfiller.billing.model.PlanTerms
import bg.taxfiller.billing.model.PlanWithdrawal
import bg.taxfiller.billing.model.ValidationFailedException
import bg.taxfiller.billing.model.WithdrawalMath
import bg.taxfiller.billing.model.WithdrawalPeriodOverException
import bg.taxfiller.common.CurrencyCalendar
import bg.taxfiller.web.NotFoundException
import java.math.RoundingMode
import java.time.Clock
import java.time.Instant
import java.util.UUID

/**
 * A person's paid plans and the right of withdrawal (V14, ЗЗП чл. 50, 52а, 55, 57 `[verify]`). The account is the
 * token `sub` (authorised on it; the routes declare `account.manage` on the caller's own data); the person who acted
 * (`act.sub`, else `sub`) is kept with each record for the audit trail.
 *
 * A purchase without the express request and the acknowledgement is the law-neutral default: the service does not
 * start before the withdrawal period ends, and a withdrawal within the period refunds the whole price. With both (and
 * only both: one alone is 400) the service starts at once and a withdrawal refunds the price less what was served
 * ([WithdrawalMath]). Both are recorded with the version of their text and the time the service received them, and
 * the events [PlanEventRecorder] writes let notification-service confirm them, and the withdrawal, on a durable medium.
 * Money moves nowhere here: the refund amount is recorded for the platform checkout (not built) to pay back.
 */
class PlanPurchaseService(
    private val store: PlanPurchaseStore,
    private val events: PlanEventRecorder,
    private val transactions: FirmTransactions,
    private val parts: PlanPurchaseRules,
) {
    /** Buys [request] for [caller]; the same [idempotencyKey] again answers the first purchase. */
    fun purchase(
        caller: PlanCaller,
        request: PlanPurchaseRequest,
        idempotencyKey: UUID,
    ): PlanPurchaseView {
        val offer = parts.offer(request.planKey)
        val earlyStart = parts.earlyStart(request)
        return transactions.inFirm(caller.holderId) {
            val existing = store.byKey(caller.holderId, idempotencyKey)
            if (existing != null) return@inFirm parts.view(existing)
            val purchase = parts.newPurchase(caller, request.planKey, offer, earlyStart)
            store.insert(purchase, idempotencyKey)
            events.purchased(purchase)
            parts.view(purchase)
        }
    }

    /** The account's purchases, newest first. */
    fun list(caller: PlanCaller): List<PlanPurchaseView> =
        transactions.inFirm(caller.holderId) { store.list(caller.holderId, LIST_LIMIT).map(parts::view) }

    /**
     * The withdrawal statement for purchase [id] with the version of its text. A purchase already withdrawn answers as
     * it is (the first statement stays the record); one of another account is 404; after the period, 409.
     */
    fun withdraw(
        caller: PlanCaller,
        id: UUID,
        statementVersion: String,
    ): PlanPurchaseView {
        parts.requireVersion("statementVersion", statementVersion, parts.terms.withdrawal.statementVersions)
        return transactions.inFirm(caller.holderId) {
            val purchase = store.forUpdate(caller.holderId, id) ?: throw NotFoundException()
            if (purchase.status == PlanPurchase.WITHDRAWN) return@inFirm parts.view(purchase)
            val now = parts.now()
            if (!WithdrawalMath.withinPeriod(now, purchase.withdrawalEndsAt)) throw WithdrawalPeriodOverException()
            val withdrawal = PlanWithdrawal(statementVersion, now, caller.actor, parts.refund(purchase, now))
            store.withdraw(purchase.id, withdrawal)
            val withdrawn = purchase.copy(status = PlanPurchase.WITHDRAWN, withdrawal = withdrawal)
            events.withdrawn(withdrawn)
            parts.view(withdrawn)
        }
    }

    private companion object {
        const val LIST_LIMIT = 100
    }
}

/** The rules of [PlanPurchaseService] that need no storage: the offer, the texts' versions, dates, refunds and views. */
class PlanPurchaseRules(
    val terms: PlanTerms,
    private val currencies: CurrencyCalendar,
    private val clock: Clock,
) {
    fun now(): Instant = clock.instant()

    fun offer(planKey: String): PlanOffer = terms.plans[planKey] ?: throw ValidationFailedException("planKey", "unknown_plan")

    /** The early start of [request]: both texts' versions or neither (the default: no early start). */
    fun earlyStart(request: PlanPurchaseRequest): EarlyStart? {
        val express = request.requestVersion
        val ack = request.acknowledgementVersion
        if (express == null && ack == null) return null
        if (express == null || ack == null) {
            val missing = if (express == null) "expressRequest" else "withdrawalAcknowledgement"
            throw ValidationFailedException(listOf(FieldProblem(missing, "required")))
        }
        requireVersion("expressRequest.textVersion", express, terms.withdrawal.requestVersions)
        requireVersion("withdrawalAcknowledgement.textVersion", ack, terms.withdrawal.acknowledgementVersions)
        val at = now()
        return EarlyStart(express, at, ack, at)
    }

    fun requireVersion(
        field: String,
        version: String,
        known: Set<String>,
    ) {
        if (version !in known) throw ValidationFailedException(field, "unknown_version")
    }

    fun newPurchase(
        caller: PlanCaller,
        planKey: String,
        offer: PlanOffer,
        earlyStart: EarlyStart?,
    ): PlanPurchase {
        val now = now()
        val periodEnd = WithdrawalMath.periodEnd(now, terms.withdrawal)
        val year = now.atZone(terms.withdrawal.zone).year
        val currency = currencies.currencyOf(year) ?: throw ValidationFailedException("planKey", "no_currency")
        return PlanPurchase(
            id = UUID.randomUUID(),
            holderId = caller.holderId,
            planKey = planKey,
            price = offer.price.setScale(2, RoundingMode.HALF_UP),
            termDays = offer.termDays,
            currency = currency,
            status = PlanPurchase.ACTIVE,
            concludedAt = now,
            withdrawalEndsAt = periodEnd,
            serviceStartsAt = if (earlyStart != null) now else periodEnd,
            earlyStart = earlyStart,
            purchasedBy = caller.actor,
        )
    }

    /** The refund of [purchase] for a statement received at [at], over the term the purchase was made for. */
    fun refund(
        purchase: PlanPurchase,
        at: Instant,
    ) = WithdrawalMath.refund(purchase.price, purchase.serviceStartsAt, at, purchase.termDays)

    fun view(purchase: PlanPurchase): PlanPurchaseView =
        PlanPurchaseView(
            purchase,
            purchase.status == PlanPurchase.ACTIVE && WithdrawalMath.withinPeriod(now(), purchase.withdrawalEndsAt),
        )
}
