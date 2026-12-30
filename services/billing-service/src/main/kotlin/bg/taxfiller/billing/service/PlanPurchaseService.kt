package bg.taxfiller.billing.service

import bg.taxfiller.billing.event.PlanEventRecorder
import bg.taxfiller.billing.model.EarlyStart
import bg.taxfiller.billing.model.FieldProblem
import bg.taxfiller.billing.model.PlanCaller
import bg.taxfiller.billing.model.PlanCatalogue
import bg.taxfiller.billing.model.PlanOffer
import bg.taxfiller.billing.model.PlanPayment
import bg.taxfiller.billing.model.PlanPurchase
import bg.taxfiller.billing.model.PlanPurchaseRequest
import bg.taxfiller.billing.model.PlanPurchaseStore
import bg.taxfiller.billing.model.PlanPurchaseView
import bg.taxfiller.billing.model.PlanRefund
import bg.taxfiller.billing.model.PlanTerms
import bg.taxfiller.billing.model.PlanTermsChangedException
import bg.taxfiller.billing.model.PlanWithdrawal
import bg.taxfiller.billing.model.PlanWithdrawnException
import bg.taxfiller.billing.model.PreparedReturn
import bg.taxfiller.billing.model.RefundOrder
import bg.taxfiller.billing.model.RefundProvider
import bg.taxfiller.billing.model.ValidationFailedException
import bg.taxfiller.billing.model.WithdrawalMath
import bg.taxfiller.billing.model.WithdrawalPeriodOverException
import bg.taxfiller.billing.model.WithdrawalRightEndedException
import bg.taxfiller.billing.model.WithdrawalStatement
import bg.taxfiller.web.NotFoundException
import java.math.BigDecimal
import java.math.RoundingMode
import java.time.Clock
import java.time.Instant
import java.util.UUID

/**
 * A person's paid plans and the right of withdrawal (V14, V31; ЗЗП чл. 50, 52а, 55, 57 `[verify]`). The account is
 * the token `sub` (authorised on it; the routes declare `account.manage` on the caller's own data); the person who
 * acted (`act.sub`, else `sub`) is kept with each record for the audit trail.
 *
 * A purchase without the express request and the acknowledgement is the law-neutral default: the service does not
 * start before the withdrawal period ends, and a withdrawal within the period refunds the whole price. With both (and
 * only both: one alone is 400) the service starts at once, a withdrawal refunds the price less what was served
 * ([WithdrawalMath]), and the right ends once the service is performed in full. The price, currency and term come from
 * the [PlanCatalogue], never from the caller. A refund above 0 goes to the [RefundProvider]: through the provider the
 * price was paid with (V31), else recorded as owed. While a provider takes plan payments a purchase is `due` until paid
 * ([PlanPaymentService]); a withdrawal before it is paid refunds nothing (nothing was paid).
 */
class PlanPurchaseService(
    private val store: PlanPurchaseStore,
    private val events: PlanEventRecorder,
    private val transactions: FirmTransactions,
    private val parts: PlanPurchaseRules,
    private val refunds: RefundProvider,
) {
    /** Buys [request] for [caller]; the same [idempotencyKey] again answers the first purchase. */
    fun purchase(
        caller: PlanCaller,
        request: PlanPurchaseRequest,
        idempotencyKey: UUID,
    ): PlanPurchaseView {
        val offer = parts.offer(request)
        val earlyStart = parts.earlyStart(request)
        return transactions.inFirm(caller.holderId) {
            val existing = store.byKey(caller.holderId, idempotencyKey)
            if (existing != null) return@inFirm parts.view(existing)
            val purchase = parts.newPurchase(caller, offer, earlyStart)
            store.insert(purchase, idempotencyKey)
            events.purchased(purchase)
            parts.view(purchase)
        }
    }

    /** The plans on offer now (V31): the configured catalogue in the currency of this year; empty when none is set. */
    fun offers(): List<PlanOffer> = parts.offered()

    /** The account's purchases, newest first. */
    fun list(caller: PlanCaller): List<PlanPurchaseView> =
        transactions.inFirm(caller.holderId) { store.list(caller.holderId, LIST_LIMIT).map(parts::view) }

    /**
     * The withdrawal [statement] for purchase [id]: the version of its text and the person's name (400 `required` or
     * `invalid`; the receipt repeats it, ЗЗП чл. 52а, ал. 3 and 5). A purchase already withdrawn answers as
     * it is (the first statement stays the record); one of another account is 404; after the period, 409
     * `withdrawal_period_over`; after full performance that ended the right, 409 `withdrawal_right_ended`.
     */
    fun withdraw(
        caller: PlanCaller,
        id: UUID,
        statement: WithdrawalStatement,
    ): PlanPurchaseView {
        parts.requireVersion("statementVersion", statement.version, parts.terms.withdrawal.statementVersions)
        val name = parts.consumerName(statement.consumerName)
        return transactions.inFirm(caller.holderId) {
            val purchase = store.forUpdate(caller.holderId, id) ?: throw NotFoundException()
            if (purchase.status == PlanPurchase.WITHDRAWN) return@inFirm parts.view(purchase)
            val now = parts.now()
            if (!WithdrawalMath.withinPeriod(now, purchase.withdrawalEndsAt)) throw WithdrawalPeriodOverException()
            if (parts.rightEnded(purchase, now)) throw WithdrawalRightEndedException()
            // V31: nothing comes back of a price not paid yet (an open checkout paid later is refunded in full then)
            val refund = if (purchase.payment?.isPaid == false) BigDecimal.ZERO.setScale(2) else parts.refund(purchase, now)
            val withdrawal = PlanWithdrawal(statement.version, now, caller.actor, refund, payBack(purchase, refund), name)
            store.withdraw(purchase.id, withdrawal)
            val withdrawn = purchase.copy(status = PlanPurchase.WITHDRAWN, withdrawal = withdrawal)
            events.withdrawn(withdrawn)
            parts.view(withdrawn)
        }
    }

    /**
     * Marks the service of purchase [id] of account [holderId] performed in full now (V31), for the service call that
     * delivers what the plan covers; [by] is the calling client, kept for the audit trail. A second mark answers the
     * first; a withdrawn purchase is 409 `plan_withdrawn`. With an early start this ends the right of withdrawal.
     */
    fun markPerformed(
        holderId: UUID,
        id: UUID,
        by: String,
    ): PlanPurchaseView =
        transactions.inFirm(holderId) {
            val purchase = store.forUpdate(holderId, id) ?: throw NotFoundException()
            if (purchase.status == PlanPurchase.WITHDRAWN) throw PlanWithdrawnException()
            perform(purchase, by)
        }

    /**
     * V40: filing-service says a return of account [holderId] was prepared ([prepared]); every active purchase of that
     * account that covers it ([PlanPurchaseRules.covers]) is marked performed in full now, as [markPerformed] does. No
     * purchase is the normal case (an empty answer); a withdrawn purchase is never marked; another account's purchases
     * are never read (the account binds row-level security). Marking again answers each first mark.
     */
    fun markCovering(
        holderId: UUID,
        prepared: PreparedReturn,
        by: String,
    ): List<PlanPurchaseView> =
        transactions.inFirm(holderId) {
            store
                .list(holderId, LIST_LIMIT)
                .filter { parts.covers(it, prepared) }
                .mapNotNull { store.forUpdate(holderId, it.id) }
                .filter { it.status == PlanPurchase.ACTIVE }
                .map { perform(it, by) }
        }

    /** Marks [purchase] (locked, active) performed now by [by], unless a first mark exists: then that one stands. */
    private fun perform(
        purchase: PlanPurchase,
        by: String,
    ): PlanPurchaseView {
        if (purchase.performedAt != null) return parts.view(purchase)
        val now = parts.now()
        store.markPerformed(purchase.id, now, by)
        return parts.view(purchase.copy(performedAt = now, performedBy = by))
    }

    /** Asks the provider to pay [refund] of [purchase] back; nothing to pay when it is 0. */
    private fun payBack(
        purchase: PlanPurchase,
        refund: BigDecimal,
    ): PlanRefund? {
        if (refund.signum() <= 0) return null
        val paid = purchase.payment?.takeIf { it.isPaid }
        return refunds.refund(RefundOrder(purchase.id, purchase.holderId, refund, purchase.currency, paid?.provider, paid?.reference))
    }

    private companion object {
        const val LIST_LIMIT = 100
    }
}

/** The rules of [PlanPurchaseService] that need no storage: the offer, the texts' versions, dates, refunds and views. */
class PlanPurchaseRules(
    val terms: PlanTerms,
    private val catalogue: PlanCatalogue,
    private val clock: Clock,
    /** V31: the provider plan payments go through (null: none, no payment is taken and purchases carry no payment). */
    private val paymentProvider: String? = null,
) {
    fun now(): Instant = clock.instant()

    fun offered(): List<PlanOffer> = catalogue.offered(now())

    /** The plan of [request] on offer now, at the version of its terms the person was shown when they name one. */
    fun offer(request: PlanPurchaseRequest): PlanOffer {
        val offer = catalogue.offer(request.planKey, now()) ?: throw ValidationFailedException("planKey", "unknown_plan")
        val shown = request.termsVersion
        if (shown != null && shown != offer.termsVersion) throw PlanTermsChangedException()
        return offer
    }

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

    /**
     * The name in a withdrawal statement, single-spaced. The receipt e-mail prints it, so it takes only what
     * notification-service's `person_name` parameter takes: letters, spaces, dots, apostrophes and hyphens.
     */
    fun consumerName(given: String?): String {
        val name = given.orEmpty().trim().replace(SPACES, " ")
        if (name.isEmpty()) throw ValidationFailedException("consumerName", "required")
        if (!name.matches(PERSON_NAME)) throw ValidationFailedException("consumerName", "invalid")
        return name
    }

    /** A new purchase of [offer]: its price, currency, term and terms version are the catalogue's, never the caller's. */
    fun newPurchase(
        caller: PlanCaller,
        offer: PlanOffer,
        earlyStart: EarlyStart?,
    ): PlanPurchase {
        val now = now()
        val periodEnd = WithdrawalMath.periodEnd(now, terms.withdrawal)
        return PlanPurchase(
            id = UUID.randomUUID(),
            holderId = caller.holderId,
            planKey = offer.key,
            price = offer.price.setScale(2, RoundingMode.HALF_UP),
            termDays = offer.termDays,
            currency = offer.currency,
            status = PlanPurchase.ACTIVE,
            concludedAt = now,
            withdrawalEndsAt = periodEnd,
            serviceStartsAt = if (earlyStart != null) now else periodEnd,
            earlyStart = earlyStart,
            purchasedBy = caller.actor,
            termsVersion = offer.termsVersion,
            payment = paymentProvider?.let { PlanPayment(PlanPayment.DUE, it) },
        )
    }

    /** The refund of [purchase] for a statement received at [at], over the term the purchase was made for. */
    fun refund(
        purchase: PlanPurchase,
        at: Instant,
    ): BigDecimal = WithdrawalMath.refund(purchase.price, purchase.serviceStartsAt, at, purchase.termDays)

    /** When [purchase] is (or will be) performed in full: marked by a service call, or its term served. */
    fun performedAt(purchase: PlanPurchase): Instant =
        WithdrawalMath.performedAt(purchase.serviceStartsAt, purchase.termDays, purchase.performedAt)

    /**
     * Whether [purchase] covers the return [prepared] (V40): active, bought no later than the preparation, and its term
     * not served out by then. The plans do not say yet which years or countries they cover (the catalogue has no such
     * field), so every plan in its term covers any of the account's returns `[assumption]`.
     */
    fun covers(
        purchase: PlanPurchase,
        prepared: PreparedReturn,
    ): Boolean {
        val at = prepared.preparedAt
        val termEnd = WithdrawalMath.performedAt(purchase.serviceStartsAt, purchase.termDays, null)
        return purchase.status == PlanPurchase.ACTIVE && !at.isBefore(purchase.concludedAt) && at.isBefore(termEnd)
    }

    /** Whether full performance after an early start has ended the right of withdrawal of [purchase] at [at]. */
    fun rightEnded(
        purchase: PlanPurchase,
        at: Instant,
    ): Boolean = WithdrawalMath.rightEnded(purchase.earlyStart != null, performedAt(purchase), at)

    fun view(purchase: PlanPurchase): PlanPurchaseView {
        val now = now()
        val performed = performedAt(purchase).takeIf { purchase.status == PlanPurchase.ACTIVE && !now.isBefore(it) }
        val open =
            purchase.status == PlanPurchase.ACTIVE &&
                WithdrawalMath.withinPeriod(now, purchase.withdrawalEndsAt) &&
                !rightEnded(purchase, now)
        return PlanPurchaseView(purchase, open, performed)
    }

    private companion object {
        val SPACES = Regex("\\s+")
        val PERSON_NAME = Regex("^\\p{L}[\\p{L}\\p{M} .'’\\-]{0,119}$")
    }
}
