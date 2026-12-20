package bg.taxfiller.billing.model

import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus
import java.math.BigDecimal
import java.time.Instant
import java.time.ZoneId
import java.util.UUID

// V14: a person's paid plan and the consumer's right of withdrawal (ЗЗП чл. 50, 52а, 55, 57 [verify]). The legal
// constants (the period, the texts' versions) come from configuration (`taxfiller.billing.plans`), never from code.

/** A paid plan on offer: its price (in the currency of the purchase year, CY06) and the term its price covers. */
data class PlanOffer(
    val price: BigDecimal,
    val termDays: Long,
)

/**
 * The withdrawal rules this environment applies `[verify]`: the period in days from the day the contract was made,
 * the zone whose calendar counts the days, and the versions of the three texts a person may have been shown (the
 * express request to start early, the acknowledgement about the right of withdrawal, the withdrawal statement).
 */
data class WithdrawalTerms(
    val periodDays: Long,
    val zone: ZoneId,
    val requestVersions: Set<String>,
    val acknowledgementVersions: Set<String>,
    val statementVersions: Set<String>,
)

/** The plans on offer by key and the withdrawal rules. */
data class PlanTerms(
    val plans: Map<String, PlanOffer>,
    val withdrawal: WithdrawalTerms,
)

/** The express request to start within the withdrawal period and the acknowledgement, each with its text version and time. */
data class EarlyStart(
    val requestVersion: String,
    val requestedAt: Instant,
    val acknowledgementVersion: String,
    val acknowledgedAt: Instant,
)

/** The withdrawal statement as received: its text version, when it arrived, who sent it and the refund it gives. */
data class PlanWithdrawal(
    val statementVersion: String,
    val receivedAt: Instant,
    val by: String,
    val refund: BigDecimal,
)

/** One purchase of a paid plan by an account ([holderId], the token `sub`); `active` or `withdrawn`. */
data class PlanPurchase(
    val id: UUID,
    val holderId: UUID,
    val planKey: String,
    val price: BigDecimal,
    /** The term the price covers, as offered when bought (the refund after an early start is counted over it). */
    val termDays: Long,
    val currency: String,
    val status: String,
    val concludedAt: Instant,
    val withdrawalEndsAt: Instant,
    val serviceStartsAt: Instant,
    val earlyStart: EarlyStart?,
    val purchasedBy: String,
    val withdrawal: PlanWithdrawal? = null,
) {
    companion object {
        const val ACTIVE = "active"
        const val WITHDRAWN = "withdrawn"
    }
}

/** A purchase with whether its withdrawal function is open now (the client shows "Withdraw from the contract here" then). */
data class PlanPurchaseView(
    val purchase: PlanPurchase,
    val canWithdraw: Boolean,
)

/** What a person asks for when buying: the plan and, optionally, the early start with its two text versions. */
data class PlanPurchaseRequest(
    val planKey: String,
    val requestVersion: String?,
    val acknowledgementVersion: String?,
)

/** Who asks: the account the purchase belongs to ([holderId], token `sub`) and the person to audit ([actor], `act.sub` else `sub`). */
data class PlanCaller(
    val holderId: UUID,
    val actor: String,
)

/** Storage of `plan_purchase` (V7); every call runs in a transaction that bound the account for row-level security. */
interface PlanPurchaseStore {
    fun insert(
        purchase: PlanPurchase,
        idempotencyKey: UUID,
    )

    fun byKey(
        holderId: UUID,
        idempotencyKey: UUID,
    ): PlanPurchase?

    /** The purchase, locked for the rest of the transaction (a withdrawal sent twice at once is taken once). */
    fun forUpdate(
        holderId: UUID,
        id: UUID,
    ): PlanPurchase?

    /** The account's purchases, newest first (at most [limit]). */
    fun list(
        holderId: UUID,
        limit: Int,
    ): List<PlanPurchase>

    fun withdraw(
        id: UUID,
        withdrawal: PlanWithdrawal,
    )
}

/** 409 `withdrawal_period_over`: the withdrawal statement arrived after the withdrawal period ended. */
class WithdrawalPeriodOverException :
    ProblemException(HttpStatus.CONFLICT, "withdrawal_period_over", "The withdrawal period of this purchase has ended")
