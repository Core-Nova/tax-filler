package bg.taxfiller.billing.model

import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus
import java.math.BigDecimal
import java.math.RoundingMode
import java.time.Instant
import java.time.LocalDate
import java.time.temporal.ChronoUnit
import java.util.UUID

// V42: ending a paid plan's contract apart from withdrawing from it (terms of service 1.5, 9.1, 12.2).

/** The contract of a purchase ended before its time by [by]: when, the refund and, above 0, where paying it back stands. */
data class PlanEnding(
    val at: Instant,
    val by: String,
    val refund: BigDecimal,
    val refundState: PlanRefund? = null,
)

/**
 * What ending a contract early pays back `[assumption]`: the owner has not decided the rule yet, and this is its only place.
 *
 * - A plan for a term: the unused share of the term by days, price x unused days / term days, half up to cents. A day
 *   is a calendar day of the terms' zone from the day the service started; the day the contract ends on is not counted
 *   as used. Before the service has started nothing is used and the whole price comes back.
 * - A plan for one return: the whole price while that return is not prepared, nothing afterwards.
 */
object PlanEndMath {
    private const val CENTS = 2

    fun termRefund(
        price: BigDecimal,
        termDays: Long,
        startsOn: LocalDate,
        endsOn: LocalDate,
    ): BigDecimal {
        val used = ChronoUnit.DAYS.between(startsOn, endsOn).coerceIn(0, termDays)
        return price.multiply(BigDecimal.valueOf(termDays - used)).divide(BigDecimal.valueOf(termDays), CENTS, RoundingMode.HALF_UP)
    }

    fun oneReturnRefund(
        price: BigDecimal,
        prepared: Boolean,
    ): BigDecimal = (if (prepared) BigDecimal.ZERO else price).setScale(CENTS, RoundingMode.HALF_UP)
}

/**
 * What the account screen shows before an account is deleted (V42), per purchase that still matters: whether it may be
 * withdrawn from or ended now, what each would pay back, and a refund still waiting to be paid.
 */
data class PlanClosing(
    val purchase: PlanPurchase,
    val canWithdraw: Boolean,
    val canEnd: Boolean,
    val refundIfWithdrawn: BigDecimal?,
    val refundIfEnded: BigDecimal?,
    val refundWaiting: Boolean,
)

/**
 * The full confirmation of a purchase as it was made (V42), in both languages: written once with the purchase and never
 * changed, so it stays what the buyer was told whatever the catalogue or the terms say later.
 */
data class PlanConfirmation(
    val purchaseId: UUID,
    val holderId: UUID,
    val createdAt: Instant,
    val texts: Map<String, String>,
)

interface PlanConfirmationStore {
    fun insert(confirmation: PlanConfirmation)

    fun find(
        holderId: UUID,
        purchaseId: UUID,
    ): PlanConfirmation?
}

/** What is known of a deleted account here: that it was erased, and whether identity-service was told it is complete. */
interface PlanErasureStore {
    fun erased(holderId: UUID): Boolean

    fun markErased(
        holderId: UUID,
        at: Instant,
    )

    /** True the first time the erasure of [holderId] is confirmed. */
    fun markConfirmed(
        holderId: UUID,
        at: Instant,
    ): Boolean

    /** Whether a checkout was ever opened for purchase [id] (a payment for it may still arrive). */
    fun hasCheckout(id: UUID): Boolean

    /** Deletes purchase [id] and its stored confirmation. */
    fun delete(id: UUID)

    /** Removes the stored confirmation of [id] and who acted; the name in a withdrawal too unless [keepName]. */
    fun strip(
        id: UUID,
        keepName: Boolean,
    )
}

/** 409 `plan_ended` (V42): the contract was ended before; there is nothing left to withdraw from or to perform. */
class PlanEndedException : ProblemException(HttpStatus.CONFLICT, "plan_ended", "The contract of this purchase has ended")

/** 409 `plan_ends_with_term` (V42): a plan for a term is performed only when its term ends; no return ends it sooner. */
class PlanEndsWithTermException :
    ProblemException(HttpStatus.CONFLICT, "plan_ends_with_term", "A plan for a term is performed in full only when its term ends")
