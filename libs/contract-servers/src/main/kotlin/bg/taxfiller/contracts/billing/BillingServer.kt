// GENERATED from contracts/openapi/billing.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.billing

import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PatchMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.ResponseStatus
import java.time.Instant
import java.util.UUID

// Not generated (implement these by hand):
//   GET /v1/sandbox/checkout/{id} (sandboxCheckoutPage): answer text/html
//   GET /actuator/health/liveness (healthLive): outside /v1 (framework or @Unversioned)
//   GET /version (version): outside /v1 (framework or @Unversioned)

/** `POST /v1/plan-purchases/{id}/checkout` of billing-service (`checkoutPlanPurchase`). */
interface CheckoutPlanPurchaseEndpoint {
    @PostMapping("/plan-purchases/{id}/checkout")
    fun checkoutPlanPurchase(
        @PathVariable("id") id: UUID,
    ): CheckoutLink
}

/** `GET /v1/plan-purchases/closing-check` of billing-service (`checkPlansBeforeClosing`). */
interface CheckPlansBeforeClosingEndpoint {
    @GetMapping("/plan-purchases/closing-check")
    fun checkPlansBeforeClosing(): PlanClosingCheck
}

/** `POST /v1/statement-matches/{id}/confirm` of billing-service (`confirmStatementMatch`). */
interface ConfirmStatementMatchEndpoint {
    @PostMapping("/statement-matches/{id}/confirm")
    fun confirmStatementMatch(
        @PathVariable("id") id: UUID,
        @RequestBody(required = false) request: StatementMatchConfirm?,
    ): StatementMatch
}

/** `POST /v1/extra-work` of billing-service (`createExtraWork`). */
interface CreateExtraWorkEndpoint {
    @PostMapping("/extra-work")
    fun createExtraWork(
        @RequestBody request: ExtraWorkData,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
    ): ResponseEntity<ExtraWork>
}

/** `POST /v1/invoices` of billing-service (`createInvoice`). */
interface CreateInvoiceEndpoint {
    @PostMapping("/invoices")
    fun createInvoice(
        @RequestBody request: InvoiceCreate,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
    ): ResponseEntity<Invoice>
}

/** `POST /v1/invoices/{id}/credit-notes` of billing-service (`creditInvoice`). */
interface CreditInvoiceEndpoint {
    @PostMapping("/invoices/{id}/credit-notes")
    fun creditInvoice(
        @PathVariable("id") id: UUID,
        @RequestBody request: CreditNoteInput,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Invoice>
}

/** `POST /v1/invoices/{id}/debit-notes` of billing-service (`debitInvoice`). */
interface DebitInvoiceEndpoint {
    @PostMapping("/invoices/{id}/debit-notes")
    fun debitInvoice(
        @PathVariable("id") id: UUID,
        @RequestBody request: DebitNoteInput,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Invoice>
}

/** `DELETE /v1/extra-work/{id}` of billing-service (`deleteExtraWork`). */
interface DeleteExtraWorkEndpoint {
    @DeleteMapping("/extra-work/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun deleteExtraWork(
        @PathVariable("id") id: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    )
}

/** `DELETE /v1/invoices/{id}` of billing-service (`deleteInvoice`). */
interface DeleteInvoiceEndpoint {
    @DeleteMapping("/invoices/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun deleteInvoice(
        @PathVariable("id") id: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    )
}

/** `POST /v1/plan-purchases/{id}/termination` of billing-service (`endPlanContract`). */
interface EndPlanContractEndpoint {
    @PostMapping("/plan-purchases/{id}/termination")
    fun endPlanContract(
        @PathVariable("id") id: UUID,
    ): PlanPurchase
}

/** `GET /v1/users/me/export` of billing-service (`exportMyPlanPurchases`). */
interface ExportMyPlanPurchasesEndpoint {
    @GetMapping("/users/me/export")
    fun exportMyPlanPurchases(): PlanExport
}

/** `GET /v1/settings` of billing-service (`getBillingSettings`). */
interface GetBillingSettingsEndpoint {
    @GetMapping("/settings")
    fun getBillingSettings(): BillingSettings
}

/** `GET /v1/extra-work/{id}` of billing-service (`getExtraWork`). */
interface GetExtraWorkEndpoint {
    @GetMapping("/extra-work/{id}")
    fun getExtraWork(
        @PathVariable("id") id: UUID,
    ): ResponseEntity<ExtraWork>
}

/** `GET /v1/invoices/{id}` of billing-service (`getInvoice`). */
interface GetInvoiceEndpoint {
    @GetMapping("/invoices/{id}")
    fun getInvoice(
        @PathVariable("id") id: UUID,
    ): ResponseEntity<Invoice>
}

/** `GET /v1/plan-purchases/{id}/confirmation` of billing-service (`getPlanConfirmation`). */
interface GetPlanConfirmationEndpoint {
    @GetMapping("/plan-purchases/{id}/confirmation")
    fun getPlanConfirmation(
        @PathVariable("id") id: UUID,
        @RequestParam("language", required = false) language: String?,
    ): PlanConfirmation
}

/** `GET /v1/plans/{key}/terms/{version}` of billing-service (`getPlanTerms`). */
interface GetPlanTermsEndpoint {
    @GetMapping("/plans/{key}/terms/{version}")
    fun getPlanTerms(
        @PathVariable("key") key: String,
        @PathVariable("version") version: String,
        @RequestParam("language", required = false) language: String?,
    ): PlanTermsText
}

/** `GET /v1/statement-matching/settings` of billing-service (`getStatementMatchingSettings`). */
interface GetStatementMatchingSettingsEndpoint {
    @GetMapping("/statement-matching/settings")
    fun getStatementMatchingSettings(): StatementMatchingSettings
}

/** `GET /v1/workspaces/{id}/slots/{season}/facts` of billing-service (`getWorkspaceSlotFacts`). */
interface GetWorkspaceSlotFactsEndpoint {
    @GetMapping("/workspaces/{id}/slots/{season}/facts")
    fun getWorkspaceSlotFacts(
        @PathVariable("id") id: UUID,
        @PathVariable("season") season: Int,
        @RequestParam("taxpayerId", required = false) taxpayerId: UUID?,
    ): WorkspaceSlots
}

/** `GET /v1/workspaces/{id}/slots` of billing-service (`getWorkspaceSlots`). */
interface GetWorkspaceSlotsEndpoint {
    @GetMapping("/workspaces/{id}/slots")
    fun getWorkspaceSlots(
        @PathVariable("id") id: UUID,
        @RequestParam("season") season: Int,
        @RequestParam("taxpayerId", required = false) taxpayerId: UUID?,
    ): WorkspaceSlots
}

/** `GET /v1/admin/accounts/{accountId}/plan-purchases` of billing-service (`listAccountPlanPurchasesForStaff`). */
interface ListAccountPlanPurchasesForStaffEndpoint {
    @GetMapping("/admin/accounts/{accountId}/plan-purchases")
    fun listAccountPlanPurchasesForStaff(
        @PathVariable("accountId") accountId: UUID,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): StaffPlanPurchasePage
}

/** `GET /v1/extra-work` of billing-service (`listExtraWork`). */
interface ListExtraWorkEndpoint {
    @Suppress("LongParameterList") // the contract has this many parameters
    @GetMapping("/extra-work")
    fun listExtraWork(
        @RequestParam("status", required = false) status: String?,
        @RequestParam("client", required = false) client: UUID?,
        @RequestParam("q", required = false) q: String?,
        @RequestParam("sort", required = false) sort: String?,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): ExtraWorkPage
}

/** `GET /v1/extra-work/{id}/history` of billing-service (`listExtraWorkHistory`). */
interface ListExtraWorkHistoryEndpoint {
    @GetMapping("/extra-work/{id}/history")
    fun listExtraWorkHistory(
        @PathVariable("id") id: UUID,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): HistoryPage
}

/** `GET /v1/invoices/{id}/history` of billing-service (`listInvoiceHistory`). */
interface ListInvoiceHistoryEndpoint {
    @GetMapping("/invoices/{id}/history")
    fun listInvoiceHistory(
        @PathVariable("id") id: UUID,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): HistoryPage
}

/** `GET /v1/invoices/{id}/refunds` of billing-service (`listInvoiceRefunds`). */
interface ListInvoiceRefundsEndpoint {
    @GetMapping("/invoices/{id}/refunds")
    fun listInvoiceRefunds(
        @PathVariable("id") id: UUID,
    ): PaymentRefundList
}

/** `GET /v1/invoices` of billing-service (`listInvoices`). */
interface ListInvoicesEndpoint {
    @Suppress("LongParameterList") // the contract has this many parameters
    @GetMapping("/invoices")
    fun listInvoices(
        @RequestParam("status", required = false) status: String?,
        @RequestParam("client", required = false) client: UUID?,
        @RequestParam("kind", required = false) kind: String?,
        @RequestParam("period", required = false) period: String?,
        @RequestParam("q", required = false) q: String?,
        @RequestParam("sort", required = false) sort: String?,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): InvoicePage
}

/** `GET /v1/invoice-totals` of billing-service (`listInvoiceTotals`). */
interface ListInvoiceTotalsEndpoint {
    @GetMapping("/invoice-totals")
    fun listInvoiceTotals(
        @RequestParam("ids", required = false) ids: List<UUID>?,
    ): InvoiceTotalList
}

/** `GET /v1/payments` of billing-service (`listPayments`). */
interface ListPaymentsEndpoint {
    @GetMapping("/payments")
    fun listPayments(
        @RequestParam("client", required = false) client: UUID?,
        @RequestParam("invoice", required = false) invoice: UUID?,
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): PaymentPage
}

/** `GET /v1/plan-purchases` of billing-service (`listPlanPurchases`). */
interface ListPlanPurchasesEndpoint {
    @GetMapping("/plan-purchases")
    fun listPlanPurchases(): PlanPurchaseList
}

/** `GET /v1/admin/plan-refunds` of billing-service (`listPlanRefundsWaiting`). */
interface ListPlanRefundsWaitingEndpoint {
    @GetMapping("/admin/plan-refunds")
    fun listPlanRefundsWaiting(
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): StaffPlanPurchasePage
}

/** `GET /v1/plans` of billing-service (`listPlans`). */
interface ListPlansEndpoint {
    @GetMapping("/plans")
    fun listPlans(): PlanOfferList
}

/** `GET /v1/record-kinds` of billing-service (`listRecordKinds`). */
interface ListRecordKindsEndpoint {
    @GetMapping("/record-kinds")
    fun listRecordKinds(): RecordKindsPage
}

/** `GET /v1/statement-imports` of billing-service (`listStatementImports`). */
interface ListStatementImportsEndpoint {
    @GetMapping("/statement-imports")
    fun listStatementImports(
        @RequestParam("status", required = false) status: String?,
    ): StatementImportList
}

/** `GET /v1/statement-matches` of billing-service (`listStatementMatches`). */
interface ListStatementMatchesEndpoint {
    @GetMapping("/statement-matches")
    fun listStatementMatches(
        @RequestParam("document") document: UUID,
        @RequestParam("status", required = false) status: String?,
    ): StatementMatchList
}

/** `POST /v1/internal/accounts/{accountId}/plan-purchases/{id}/performance` of billing-service (`markPlanPerformed`). */
interface MarkPlanPerformedEndpoint {
    @PostMapping("/internal/accounts/{accountId}/plan-purchases/{id}/performance")
    fun markPlanPerformed(
        @PathVariable("accountId") accountId: UUID,
        @PathVariable("id") id: UUID,
    ): PlanPerformance
}

/** `POST /v1/internal/accounts/{accountId}/plan-purchases/performance` of billing-service (`markPlansPerformedForReturn`). */
interface MarkPlansPerformedForReturnEndpoint {
    @PostMapping("/internal/accounts/{accountId}/plan-purchases/performance")
    fun markPlansPerformedForReturn(
        @PathVariable("accountId") accountId: UUID,
        @RequestBody request: PreparedReturnInput,
    ): PlanPerformanceList
}

/** `POST /v1/webhooks/payments/{provider}` of billing-service (`paymentProviderWebhook`). */
interface PaymentProviderWebhookEndpoint {
    @PostMapping("/webhooks/payments/{provider}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun paymentProviderWebhook(
        @PathVariable("provider") provider: String,
        @RequestBody request: Map<String, Any?>,
        @RequestHeader("X-Signature") xSignature: String,
        @RequestHeader("X-Timestamp") xTimestamp: Instant,
    )
}

/** `POST /v1/portal/invoices/{id}/charges` of billing-service (`portalChargeInvoice`). */
interface PortalChargeInvoiceEndpoint {
    @PostMapping("/portal/invoices/{id}/charges")
    @ResponseStatus(HttpStatus.ACCEPTED)
    fun portalChargeInvoice(
        @PathVariable("id") id: UUID,
        @RequestBody request: ChargeInput,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
    ): PaymentAttempt
}

/** `POST /v1/portal/invoices/{id}/checkout` of billing-service (`portalCheckoutInvoice`). */
interface PortalCheckoutInvoiceEndpoint {
    @PostMapping("/portal/invoices/{id}/checkout")
    fun portalCheckoutInvoice(
        @PathVariable("id") id: UUID,
    ): CheckoutLink
}

/** `GET /v1/portal/invoices/{id}` of billing-service (`portalGetInvoice`). */
interface PortalGetInvoiceEndpoint {
    @GetMapping("/portal/invoices/{id}")
    fun portalGetInvoice(
        @PathVariable("id") id: UUID,
    ): ResponseEntity<Invoice>
}

/** `GET /v1/portal/invoices` of billing-service (`portalListInvoices`). */
interface PortalListInvoicesEndpoint {
    @GetMapping("/portal/invoices")
    fun portalListInvoices(
        @RequestParam("limit", required = false) limit: Int?,
        @RequestParam("cursor", required = false) cursor: String?,
    ): InvoicePage
}

/** `GET /v1/portal/invoices/{id}/attempts` of billing-service (`portalListPaymentAttempts`). */
interface PortalListPaymentAttemptsEndpoint {
    @GetMapping("/portal/invoices/{id}/attempts")
    fun portalListPaymentAttempts(
        @PathVariable("id") id: UUID,
    ): PaymentAttemptList
}

/** `GET /v1/portal/payment-methods` of billing-service (`portalListPaymentMethods`). */
interface PortalListPaymentMethodsEndpoint {
    @GetMapping("/portal/payment-methods")
    fun portalListPaymentMethods(): SavedMethodList
}

/** `DELETE /v1/portal/payment-methods/{id}` of billing-service (`portalRemovePaymentMethod`). */
interface PortalRemovePaymentMethodEndpoint {
    @DeleteMapping("/portal/payment-methods/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun portalRemovePaymentMethod(
        @PathVariable("id") id: UUID,
    )
}

/** `POST /v1/portal/payment-methods` of billing-service (`portalSavePaymentMethod`). */
interface PortalSavePaymentMethodEndpoint {
    @PostMapping("/portal/payment-methods")
    @ResponseStatus(HttpStatus.CREATED)
    fun portalSavePaymentMethod(
        @RequestBody request: SavedMethodInput,
    ): SavedMethodSetup
}

/** `POST /v1/statement-imports/{documentId}/proposals` of billing-service (`proposeStatementMatches`). */
interface ProposeStatementMatchesEndpoint {
    @PostMapping("/statement-imports/{documentId}/proposals")
    fun proposeStatementMatches(
        @PathVariable("documentId") documentId: UUID,
    ): StatementMatchList
}

/** `POST /v1/plan-purchases` of billing-service (`purchasePlan`). */
interface PurchasePlanEndpoint {
    @PostMapping("/plan-purchases")
    @ResponseStatus(HttpStatus.CREATED)
    fun purchasePlan(
        @RequestBody request: PlanPurchaseInput,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
    ): PlanPurchase
}

/** `POST /v1/invoices/{id}/payments` of billing-service (`recordInvoicePayment`). */
interface RecordInvoicePaymentEndpoint {
    @PostMapping("/invoices/{id}/payments")
    fun recordInvoicePayment(
        @PathVariable("id") id: UUID,
        @RequestBody request: PaymentInput,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Invoice>
}

/** `POST /v1/admin/accounts/{accountId}/plan-purchases/{id}/refund-payment` of billing-service (`recordPlanRefundPaid`). */
interface RecordPlanRefundPaidEndpoint {
    @PostMapping("/admin/accounts/{accountId}/plan-purchases/{id}/refund-payment")
    fun recordPlanRefundPaid(
        @PathVariable("accountId") accountId: UUID,
        @PathVariable("id") id: UUID,
        @RequestBody request: PlanRefundPaymentInput,
    ): PlanPurchase
}

/** `POST /v1/invoices/{id}/refunds` of billing-service (`refundInvoicePayment`). */
interface RefundInvoicePaymentEndpoint {
    @PostMapping("/invoices/{id}/refunds")
    @ResponseStatus(HttpStatus.CREATED)
    fun refundInvoicePayment(
        @PathVariable("id") id: UUID,
        @RequestBody request: PaymentRefundInput,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
    ): PaymentRefund
}

/** `POST /v1/statement-matches/{id}/reject` of billing-service (`rejectStatementMatch`). */
interface RejectStatementMatchEndpoint {
    @PostMapping("/statement-matches/{id}/reject")
    fun rejectStatementMatch(
        @PathVariable("id") id: UUID,
    ): StatementMatch
}

/** `POST /v1/invoices/{id}/remind` of billing-service (`remindInvoice`). */
interface RemindInvoiceEndpoint {
    @PostMapping("/invoices/{id}/remind")
    @ResponseStatus(HttpStatus.ACCEPTED)
    fun remindInvoice(
        @PathVariable("id") id: UUID,
    )
}

/** `POST /v1/sandbox/checkout/{id}/cancel` of billing-service (`sandboxCheckoutCancel`). */
interface SandboxCheckoutCancelEndpoint {
    @PostMapping("/sandbox/checkout/{id}/cancel")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun sandboxCheckoutCancel(
        @PathVariable("id") id: UUID,
    )
}

/** `POST /v1/sandbox/checkout/{id}/pay` of billing-service (`sandboxCheckoutPay`). */
interface SandboxCheckoutPayEndpoint {
    @PostMapping("/sandbox/checkout/{id}/pay")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun sandboxCheckoutPay(
        @PathVariable("id") id: UUID,
    )
}

/** `PUT /v1/settings` of billing-service (`setBillingSettings`). */
interface SetBillingSettingsEndpoint {
    @PutMapping("/settings")
    fun setBillingSettings(
        @RequestBody request: BillingSettings,
    ): BillingSettings
}

/** `PUT /v1/statement-matching/settings` of billing-service (`setStatementMatchingSettings`). */
interface SetStatementMatchingSettingsEndpoint {
    @PutMapping("/statement-matching/settings")
    fun setStatementMatchingSettings(
        @RequestBody request: StatementMatchingSettings,
    ): StatementMatchingSettings
}

/** `PUT /v1/workspaces/{id}/slots/{season}` of billing-service (`setWorkspaceSlotEntitlement`). */
interface SetWorkspaceSlotEntitlementEndpoint {
    @PutMapping("/workspaces/{id}/slots/{season}")
    fun setWorkspaceSlotEntitlement(
        @PathVariable("id") id: UUID,
        @PathVariable("season") season: Int,
        @RequestBody request: SlotEntitlement,
    ): WorkspaceSlots
}

/** `POST /v1/extra-work/{id}/transitions` of billing-service (`transitionExtraWork`). */
interface TransitionExtraWorkEndpoint {
    @PostMapping("/extra-work/{id}/transitions")
    fun transitionExtraWork(
        @PathVariable("id") id: UUID,
        @RequestBody request: TransitionRequest,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<ExtraWork>
}

/** `POST /v1/invoices/{id}/transitions` of billing-service (`transitionInvoice`). */
interface TransitionInvoiceEndpoint {
    @PostMapping("/invoices/{id}/transitions")
    fun transitionInvoice(
        @PathVariable("id") id: UUID,
        @RequestBody request: TransitionRequest,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Invoice>
}

/** `PATCH /v1/extra-work/{id}` of billing-service (`updateExtraWork`). */
interface UpdateExtraWorkEndpoint {
    @PatchMapping("/extra-work/{id}")
    fun updateExtraWork(
        @PathVariable("id") id: UUID,
        @RequestBody request: ExtraWorkData,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<ExtraWork>
}

/** `PATCH /v1/invoices/{id}` of billing-service (`updateInvoice`). */
interface UpdateInvoiceEndpoint {
    @PatchMapping("/invoices/{id}")
    fun updateInvoice(
        @PathVariable("id") id: UUID,
        @RequestBody request: InvoiceData,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Invoice>
}

/** `POST /v1/plan-purchases/{id}/withdrawal` of billing-service (`withdrawFromPlan`). */
interface WithdrawFromPlanEndpoint {
    @PostMapping("/plan-purchases/{id}/withdrawal")
    fun withdrawFromPlan(
        @PathVariable("id") id: UUID,
        @RequestBody request: PlanWithdrawalInput,
    ): PlanPurchase
}
