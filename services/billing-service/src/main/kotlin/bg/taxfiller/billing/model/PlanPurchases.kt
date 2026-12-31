package bg.taxfiller.billing.model

import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus
import java.math.BigDecimal
import java.time.Instant
import java.time.ZoneId
import java.util.UUID

// V14, V31: a person's paid plan and the consumer's right of withdrawal (ЗЗП чл. 50, 52а, 55, 57 [verify]). The legal
// constants (the period, the texts' versions) and the plans come from configuration (`taxfiller.billing.plans`), never
// from code.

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

/** The withdrawal rules (the plans themselves are the [PlanCatalogue]). */
data class PlanTerms(
    val withdrawal: WithdrawalTerms,
)

/** The express request to start within the withdrawal period and the acknowledgement, each with its text version and time. */
data class EarlyStart(
    val requestVersion: String,
    val requestedAt: Instant,
    val acknowledgementVersion: String,
    val acknowledgedAt: Instant,
)

/**
 * The withdrawal statement as received: its text version, when it arrived, who sent it, the refund it gives and, when
 * that refund is more than 0, where paying it back stands ([refundState], V31; null on a V14 row: read as owed).
 * [consumerName] is the name the person gave in the statement (ЗЗП чл. 52а, ал. 3, т. 1; null on a row before V13).
 */
data class PlanWithdrawal(
    val statementVersion: String,
    val receivedAt: Instant,
    val by: String,
    val refund: BigDecimal,
    val refundState: PlanRefund? = null,
    val consumerName: String? = null,
)

/** The withdrawal statement as the person sends it: the version of its text and their name (checked by the service). */
data class WithdrawalStatement(
    val version: String,
    val consumerName: String?,
)

/** The return a one-return plan was bought for (V42): its tax year and country (ISO 3166-1 alpha-2). */
data class CoveredReturn(
    val taxYear: Int,
    val country: String,
)

/** One purchase of a paid plan by an account ([holderId], the token `sub`); `active`, `withdrawn` or `ended` (V42). */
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
    /** The version of the plan's terms (price, term, what it covers) the purchase was made under (V31; null on a V14 row). */
    val termsVersion: String? = null,
    /** When a service call marked the service performed in full (V31), and by whom (the calling client). */
    val performedAt: Instant? = null,
    val performedBy: String? = null,
    /** V31: paying for it through the provider (null: no payment is taken here, as before V31 or with no provider). */
    val payment: PlanPayment? = null,
    /** V42: what was bought. A row from before has no type and is read as a plan for a term, the rule kinder to the buyer. */
    val type: PlanType = PlanType.TERM,
    /** V42: the return a one-return plan covers; null for a plan for a term. */
    val coveredReturn: CoveredReturn? = null,
    /** V42: the contract ended before its time, apart from a withdrawal. */
    val ending: PlanEnding? = null,
) {
    /** What comes back after a withdrawal or an ending; null while active. */
    val refund: BigDecimal? get() = withdrawal?.refund ?: ending?.refund

    /** Where paying [refund] back stands; null when nothing comes back. */
    val refundState: PlanRefund? get() = if (withdrawal != null) withdrawal.refundState else ending?.refundState

    /** Whether a refund still has to be paid (owed, or refused by the provider). */
    val refundWaiting: Boolean get() = refundState?.status in PlanRefund.WAITING

    fun withRefundState(state: PlanRefund): PlanPurchase =
        copy(withdrawal = withdrawal?.copy(refundState = state), ending = ending?.copy(refundState = state))

    companion object {
        const val ACTIVE = "active"
        const val WITHDRAWN = "withdrawn"
        const val ENDED = "ended"
    }
}

/**
 * A purchase with whether its withdrawal function is open now (the client shows "Withdraw from the contract here" then)
 * and when the service was performed in full, once that moment has come ([performedAt], V31).
 */
data class PlanPurchaseView(
    val purchase: PlanPurchase,
    val canWithdraw: Boolean,
    val performedAt: Instant? = null,
    /** V42: whether the contract may be ended early now: active and not performed in full yet. */
    val canEnd: Boolean = false,
)

/**
 * What a person asks for when buying: the plan, optionally the version of the plan's terms they were shown (V31: a
 * stale one is refused) and, optionally, the early start with its two text versions.
 */
data class PlanPurchaseRequest(
    val planKey: String,
    val requestVersion: String?,
    val acknowledgementVersion: String?,
    val termsVersion: String? = null,
    /** V42: the return a one-return plan is bought for; both or neither. */
    val taxYear: Int? = null,
    val country: String? = null,
)

/**
 * V40: filing-service's word that a return of an account was prepared: the return's tax year and country (ISO 3166-1
 * alpha-2) and when it was prepared. Ids and dates only. Since V42 the year and country name the one-return purchase it
 * performs (`PlanPurchaseRules.covers`).
 */
data class PreparedReturn(
    val taxYear: Int,
    val country: String,
    val preparedAt: Instant,
)

/** Who asks: the account the purchase belongs to ([holderId], token `sub`) and the person to audit ([actor], `act.sub` else `sub`). */
data class PlanCaller(
    val holderId: UUID,
    val actor: String,
)

/** Storage of `plan_purchase` (V7, V8); every call runs in a transaction that bound the account for row-level security. */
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

    /** The account's purchases, newest first, from [offset], at most [limit] (the staff list, V40). */
    fun page(
        holderId: UUID,
        offset: Int,
        limit: Int,
    ): List<PlanPurchase>

    /**
     * Withdrawn and ended purchases of every account whose refund still waits to be paid (owed or failed), the oldest withdrawal
     * first, from [offset], at most [limit] (V40). Runs with no account bound: it opens the read-only policy
     * `plan_purchase_refund_queue` for its transaction and sees nothing else.
     */
    fun refundsWaiting(
        offset: Int,
        limit: Int,
    ): List<PlanPurchase>

    fun withdraw(
        id: UUID,
        withdrawal: PlanWithdrawal,
    )

    /** Records that the contract of active purchase [id] ended early (V42). */
    fun end(
        id: UUID,
        ending: PlanEnding,
    )

    /** Records that the service of purchase [id] was performed in full at [at], marked by [by] (V31). */
    fun markPerformed(
        id: UUID,
        at: Instant,
        by: String,
    )

    /** Records where paying back the refund of withdrawn or ended purchase [id] stands (V31). */
    fun settleRefund(
        id: UUID,
        refund: PlanRefund,
    )

    /** Records that purchase [id] was paid at [at] through the provider under its reference [reference] (V31). */
    fun markPaid(
        id: UUID,
        reference: String,
        at: Instant,
    )

    /**
     * A payment that arrived after the purchase was withdrawn or ended while nothing was paid (V31): the refund becomes [amount]
     * (all that was paid) and where paying it back stands.
     */
    fun refundLatePayment(
        id: UUID,
        amount: BigDecimal,
        refund: PlanRefund,
    )
}

/** 409 `withdrawal_period_over`: the withdrawal statement arrived after the withdrawal period ended. */
class WithdrawalPeriodOverException :
    ProblemException(HttpStatus.CONFLICT, "withdrawal_period_over", "The withdrawal period of this purchase has ended")

/**
 * 409 `withdrawal_right_ended` (V31): the service was performed in full after the person's express request to start
 * early and their acknowledgement, so the right of withdrawal has ended (ЗЗП чл. 57, т. 1 `[verify]`).
 */
class WithdrawalRightEndedException :
    ProblemException(
        HttpStatus.CONFLICT,
        "withdrawal_right_ended",
        "The service was performed in full at your request, so the right of withdrawal has ended",
    )

/** 409 `plan_terms_changed` (V31): the plan's terms changed since the person was shown them; show the new ones. */
class PlanTermsChangedException :
    ProblemException(HttpStatus.CONFLICT, "plan_terms_changed", "The terms of this plan have changed; read the new terms first")

/** 409 `plan_withdrawn` (V31): a withdrawn purchase is not performed any more. */
class PlanWithdrawnException : ProblemException(HttpStatus.CONFLICT, "plan_withdrawn", "This purchase was withdrawn from")
