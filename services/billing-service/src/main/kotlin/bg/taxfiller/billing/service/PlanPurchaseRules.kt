package bg.taxfiller.billing.service

import bg.taxfiller.billing.model.CoveredReturn
import bg.taxfiller.billing.model.EarlyStart
import bg.taxfiller.billing.model.FieldProblem
import bg.taxfiller.billing.model.PlanCaller
import bg.taxfiller.billing.model.PlanCatalogue
import bg.taxfiller.billing.model.PlanEndMath
import bg.taxfiller.billing.model.PlanOffer
import bg.taxfiller.billing.model.PlanPayment
import bg.taxfiller.billing.model.PlanPurchase
import bg.taxfiller.billing.model.PlanPurchaseRequest
import bg.taxfiller.billing.model.PlanPurchaseView
import bg.taxfiller.billing.model.PlanTerms
import bg.taxfiller.billing.model.PlanTermsChangedException
import bg.taxfiller.billing.model.PlanType
import bg.taxfiller.billing.model.PreparedReturn
import bg.taxfiller.billing.model.TraderDetails
import bg.taxfiller.billing.model.ValidationFailedException
import bg.taxfiller.billing.model.WithdrawalMath
import java.math.BigDecimal
import java.math.RoundingMode
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.temporal.ChronoUnit
import java.util.UUID

/** The rules of [PlanPurchaseService] that need no storage: the offer, the texts' versions, dates, refunds and views. */
class PlanPurchaseRules(
    val terms: PlanTerms,
    private val catalogue: PlanCatalogue,
    private val clock: Clock,
    /** V31: the provider plan payments go through (null: none, no payment is taken and purchases carry no payment). */
    private val paymentProvider: String? = null,
) {
    /** Now, to the microsecond the database keeps, so a repeated request answers exactly what the first one did. */
    fun now(): Instant = clock.instant().truncatedTo(ChronoUnit.MICROS)

    /** Who sells the plans (null only while none is on offer). */
    val trader: TraderDetails? get() = catalogue.trader

    fun offered(): List<PlanOffer> = catalogue.offered(now())

    /** The offer of plan [key] while its terms are at [version] (V42), else null. */
    fun offerAt(
        key: String,
        version: String,
    ): PlanOffer? = catalogue.offer(key, now())?.takeIf { it.termsVersion == version }

    /** V42: the return [request] names for a one-return [offer] (400 `required` without it); a plan for a term names none. */
    fun coveredReturn(
        request: PlanPurchaseRequest,
        offer: PlanOffer,
    ): CoveredReturn? {
        val given = mapOf("taxYear" to request.taxYear, "country" to request.country)
        if (offer.type == PlanType.TERM) {
            val extra = given.filterValues { it != null }.keys
            if (extra.isNotEmpty()) throw ValidationFailedException(extra.map { FieldProblem(it, "not_allowed") })
            return null
        }
        val year = request.taxYear
        val country = request.country
        if (year == null || country == null) {
            throw ValidationFailedException(given.filterValues { it == null }.keys.map { FieldProblem(it, "required") })
        }
        return CoveredReturn(year, country)
    }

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
        covered: CoveredReturn? = null,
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
            type = offer.type,
            coveredReturn = covered,
        )
    }

    /**
     * What a withdrawal of [purchase] at [at] pays back: nothing of a price not paid yet (V31: a checkout paid later is
     * refunded in full then); of a plan for a term the price less what was served; of a one-return plan the whole price,
     * as nothing was delivered while the right still stands (V42).
     */
    fun withdrawalRefund(
        purchase: PlanPurchase,
        at: Instant,
    ): BigDecimal =
        when {
            purchase.payment?.isPaid == false -> NOTHING
            purchase.type == PlanType.ONE_RETURN -> purchase.price.setScale(2, RoundingMode.HALF_UP)
            else -> WithdrawalMath.refund(purchase.price, purchase.serviceStartsAt, at, purchase.termDays)
        }

    /**
     * What ending the contract of [purchase] at [at] pays back (V42, [PlanEndMath]): never less than a withdrawal would
     * while that is still open, and nothing of a price not paid yet.
     */
    fun endingRefund(
        purchase: PlanPurchase,
        at: Instant,
    ): BigDecimal {
        if (purchase.payment?.isPaid == false) return NOTHING
        val zone = terms.withdrawal.zone
        val unused =
            when (purchase.type) {
                PlanType.ONE_RETURN -> PlanEndMath.oneReturnRefund(purchase.price, purchase.performedAt != null)
                PlanType.TERM ->
                    PlanEndMath.termRefund(
                        purchase.price,
                        purchase.termDays,
                        LocalDate.ofInstant(purchase.serviceStartsAt, zone),
                        LocalDate.ofInstant(at, zone),
                    )
            }
        return if (mayWithdraw(purchase, at)) unused.max(withdrawalRefund(purchase, at)) else unused
    }

    /** When [purchase] is (or will be) performed in full (V42): the end of its term, or its return prepared (null: not yet). */
    fun performedAt(purchase: PlanPurchase): Instant? =
        when (purchase.type) {
            PlanType.TERM -> WithdrawalMath.termEnd(purchase.serviceStartsAt, purchase.termDays)
            PlanType.ONE_RETURN -> purchase.performedAt
        }

    /**
     * Whether [purchase] is performed by the return [prepared] (V42): an active one-return plan for that very year and
     * country, bought no later than the preparation. A plan for a term never is.
     */
    fun covers(
        purchase: PlanPurchase,
        prepared: PreparedReturn,
    ): Boolean =
        purchase.status == PlanPurchase.ACTIVE &&
            purchase.type == PlanType.ONE_RETURN &&
            purchase.coveredReturn == CoveredReturn(prepared.taxYear, prepared.country) &&
            !prepared.preparedAt.isBefore(purchase.concludedAt)

    /** Whether full performance after an early start has ended the right of withdrawal of [purchase] at [at]. */
    fun rightEnded(
        purchase: PlanPurchase,
        at: Instant,
    ): Boolean = WithdrawalMath.rightEnded(purchase.earlyStart != null, performedAt(purchase), at)

    private fun mayWithdraw(
        purchase: PlanPurchase,
        at: Instant,
    ): Boolean =
        purchase.status == PlanPurchase.ACTIVE &&
            WithdrawalMath.withinPeriod(at, purchase.withdrawalEndsAt) &&
            !rightEnded(purchase, at)

    fun view(purchase: PlanPurchase): PlanPurchaseView {
        val now = now()
        val active = purchase.status == PlanPurchase.ACTIVE
        val performed = performedAt(purchase)?.takeIf { active && !now.isBefore(it) }
        return PlanPurchaseView(purchase, mayWithdraw(purchase, now), performed, canEnd = active && performed == null)
    }

    private companion object {
        val NOTHING: BigDecimal = BigDecimal.ZERO.setScale(2)
        val SPACES = Regex("\\s+")
        val PERSON_NAME = Regex("^\\p{L}[\\p{L}\\p{M} .'’\\-]{0,119}$")
    }
}
