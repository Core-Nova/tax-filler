package bg.taxfiller.billing.dto

import com.fasterxml.jackson.annotation.JsonInclude
import java.time.Instant
import java.util.UUID

// V42 and V49 schemas of contracts/openapi/billing.yaml: the plan's texts, ending the contract, the stored confirmation,
// the check before an account is deleted and the plan part of "export my data".

/** `PlanOfferTexts`: what a buyer is told of the plan in one language. */
data class PlanOfferTextsData(
    val name: String,
    val includes: List<String>,
    val vatStatement: String,
    val termStatement: String,
)

/** `PlanTrader`: who sells the plans. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class PlanTraderData(
    val name: String,
    val address: String,
    val registrationNumber: String,
    val email: String,
    val phone: String,
    val vatNumber: String? = null,
)

/** `PlanTermsText`: the plan's own terms at the named version, plain text. */
data class PlanTermsTextData(
    val planKey: String,
    val termsVersion: String,
    val language: String,
    val text: String,
)

/** `PlanConfirmation`: the contract's confirmation as stored with the purchase, plain text to show or save as [fileName]. */
data class PlanConfirmationData(
    val purchaseId: UUID,
    val createdAt: Instant,
    val language: String,
    val fileName: String,
    val text: String,
)

/** `PlanEnding`: the contract ended early, the refund and where paying it back stands. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class PlanEndingData(
    val endedAt: Instant,
    val refund: MoneyData,
    val refundStatus: String? = null,
    val refundPaidAt: Instant? = null,
)

/** `PlanClosingItem`: one purchase that matters before the account is deleted. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class PlanClosingItem(
    val id: UUID,
    val planKey: String,
    val status: String,
    val canWithdraw: Boolean,
    val canEnd: Boolean,
    val withdrawalEndsAt: Instant,
    val refundIfWithdrawn: MoneyData? = null,
    val refundIfEnded: MoneyData? = null,
    val refundWaiting: Boolean,
)

/** `PlanClosingCheck`: what still runs or is owed; both false and no items when nothing stands in the way. */
data class PlanClosingCheck(
    val items: List<PlanClosingItem>,
    val activePlans: Boolean,
    val refundWaiting: Boolean,
)

/** `PlanExport` (V49): every purchase of the person, for "export my data". */
data class PlanExportData(
    val planPurchases: List<PlanPurchaseData>,
)
