package bg.taxfiller.billing.dto

import com.fasterxml.jackson.annotation.JsonInclude
import jakarta.validation.Valid
import jakarta.validation.constraints.Max
import jakarta.validation.constraints.Min
import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Pattern
import java.time.Instant
import java.util.UUID

// V14 and V31 schemas of contracts/openapi/billing.yaml: a person's paid plans and the right of withdrawal. Versions and times
// only, never an address or payment details; the one name is the person's own in the withdrawal statement (PlanWithdrawalInput).

private const val PLAN_KEY = "^[a-z0-9][a-z0-9_-]{0,59}$"
private const val TEXT_VERSION = "^[A-Za-z0-9][A-Za-z0-9.-]{0,31}$"

/** `TextConsent`: the version of the text the person ticked (the time is the service's, when it received it). */
data class TextConsentInput(
    @field:NotNull @field:Pattern(regexp = TEXT_VERSION) val textVersion: String? = null,
)

/**
 * `PlanPurchaseInput`: the plan and, for an early start, the express request and the acknowledgement (both or
 * neither; neither is the default: the service starts when the withdrawal period has ended).
 */
data class PlanPurchaseInput(
    @field:NotNull @field:Pattern(regexp = PLAN_KEY) val planKey: String? = null,
    @field:Valid val expressRequest: TextConsentInput? = null,
    @field:Valid val withdrawalAcknowledgement: TextConsentInput? = null,
    /** V31: the version of the plan's terms the person was shown (`PlanOffer.termsVersion`); a stale one is 409. */
    @field:Pattern(regexp = TEXT_VERSION) val termsVersion: String? = null,
    /** V42: with a one-return plan, the return it is bought for; a plan for a term takes neither. */
    @field:Min(MIN_YEAR) @field:Max(MAX_YEAR) val taxYear: Int? = null,
    @field:Pattern(regexp = "^[A-Z]{2}$") val country: String? = null,
)

/**
 * `PlanWithdrawalInput`: the version of the withdrawal statement the person confirmed and the name they gave in it
 * (ЗЗП чл. 52а, ал. 3). The name is optional in the contract, so an older app still reaches the version check; the
 * service refuses a statement without one.
 */
data class PlanWithdrawalInput(
    @field:NotNull @field:Pattern(regexp = TEXT_VERSION) val statementVersion: String? = null,
    val consumerName: String? = null,
)

/** `PlanEarlyStart`: what was recorded of the express request and the acknowledgement. */
data class PlanEarlyStartData(
    val requestVersion: String,
    val requestedAt: Instant,
    val acknowledgementVersion: String,
    val acknowledgedAt: Instant,
)

/** `PlanWithdrawal`: the statement as received, the refund it gives and (V31) where paying it back stands. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class PlanWithdrawalData(
    val statementVersion: String,
    val receivedAt: Instant,
    val refund: MoneyData,
    val refundStatus: String? = null,
    val refundPaidAt: Instant? = null,
)

/** `PlanPurchase`: one purchase of a paid plan and the state of its right of withdrawal. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class PlanPurchaseData(
    val id: UUID,
    val planKey: String,
    val price: MoneyData,
    val status: String,
    val concludedAt: Instant,
    val withdrawalEndsAt: Instant,
    val serviceStartsAt: Instant,
    val canWithdraw: Boolean,
    val earlyStart: PlanEarlyStartData? = null,
    val withdrawal: PlanWithdrawalData? = null,
    val termsVersion: String? = null,
    val performedAt: Instant? = null,
    val payment: PlanPaymentData? = null,
    val type: String? = null,
    val taxYear: Int? = null,
    val country: String? = null,
    val canEnd: Boolean? = null,
    val ending: PlanEndingData? = null,
)

/** `PlanPayment` (V31): where paying for the purchase through the provider stands; absent when no payment is taken here. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class PlanPaymentData(
    val status: String,
    val paidAt: Instant? = null,
)

/** `PlanPurchaseList`: the account's purchases, newest first. */
data class PlanPurchaseList(
    val items: List<PlanPurchaseData>,
)

/** `PlanOffer` (V31): a plan on offer now, from the configured catalogue. */
data class PlanOfferData(
    val key: String,
    val price: MoneyData,
    val termDays: Long,
    val termsVersion: String,
    val type: String,
    val renews: Boolean,
    val priceIncludesVat: Boolean,
    val texts: Map<String, PlanOfferTextsData>,
)

/**
 * `PlanOfferList` (V31): the plans on offer now, by key; empty while no plan is configured. [takesPayment]: a purchase
 * is then paid on the provider's page (otherwise it is only recorded).
 */
data class PlanOfferList(
    val items: List<PlanOfferData>,
    val takesPayment: Boolean = false,
    /** V42: who sells them; absent only while nothing is on offer. */
    @get:JsonInclude(JsonInclude.Include.NON_NULL) val trader: PlanTraderData? = null,
)

/** `PlanRefundPaymentInput` (V37): the reference of the payment back; its shape is checked by `PlanRefundService`. */
data class PlanRefundPaymentInput(
    @field:NotNull val reference: String? = null,
)

/** `PlanPerformance` (V37): a purchase marked performed in full by a service call; ids and times only, no price. */
data class PlanPerformanceData(
    val id: UUID,
    val performedAt: Instant,
    val withdrawalRightEnded: Boolean,
)

/** `PreparedReturnInput` (V40): a return of the account was prepared: its tax year, country and when. */
data class PreparedReturnInput(
    @field:NotNull @field:Min(MIN_YEAR) @field:Max(MAX_YEAR) val taxYear: Int? = null,
    @field:NotNull @field:Pattern(regexp = "^[A-Z]{2}$") val country: String? = null,
    @field:NotNull val preparedAt: Instant? = null,
)

/** `PlanPerformanceList` (V40): the account's purchases that the prepared return marked performed; empty when none covers it. */
data class PlanPerformanceList(
    val items: List<PlanPerformanceData>,
)

private const val MIN_YEAR = 2000L
private const val MAX_YEAR = 2100L

/**
 * `StaffPlanPurchase` (V40): one purchase as staff see it before recording a refund paid by hand. Ids, the plan key,
 * amounts with their currency, dates and statuses only: never the texts' versions, a name, an address or payment
 * details beyond the reference staff recorded.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class StaffPlanPurchaseData(
    val id: UUID,
    val accountId: UUID,
    val planKey: String,
    val price: MoneyData,
    val status: String,
    val concludedAt: Instant,
    val withdrawnAt: Instant? = null,
    val endedAt: Instant? = null,
    val refund: MoneyData? = null,
    val refundStatus: String? = null,
    val refundPaidAt: Instant? = null,
    val refundReference: String? = null,
)

/** `StaffPlanPurchasePage` (V40): one page and the cursor of the next (null on the last). */
data class StaffPlanPurchasePage(
    val items: List<StaffPlanPurchaseData>,
    val nextCursor: String?,
)
