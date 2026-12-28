package bg.taxfiller.billing.service

import bg.taxfiller.billing.model.AttemptKinds
import bg.taxfiller.billing.model.AttemptStatus
import bg.taxfiller.billing.model.Caller
import bg.taxfiller.billing.model.ChargeRequest
import bg.taxfiller.billing.model.FailureReasons
import bg.taxfiller.billing.model.FeatureFlags
import bg.taxfiller.billing.model.InvoiceKind
import bg.taxfiller.billing.model.MethodKinds
import bg.taxfiller.billing.model.MethodNotUsableException
import bg.taxfiller.billing.model.MethodStatus
import bg.taxfiller.billing.model.PaymentAttempt
import bg.taxfiller.billing.model.PaymentInProgressException
import bg.taxfiller.billing.model.ProviderUnavailableException
import bg.taxfiller.billing.model.SavedMethod
import bg.taxfiller.billing.model.StoredRecord
import bg.taxfiller.billing.repository.AttemptChange
import bg.taxfiller.records.IdempotencyKeyReusedException
import bg.taxfiller.records.TransitionNotAllowedException
import bg.taxfiller.web.NotFoundException
import org.springframework.dao.DuplicateKeyException
import java.util.UUID

/**
 * Paying an invoice with a saved card (AF40, `billing.saved_methods`): an off-session charge through the provider
 * adapter for what is still open on an issued, part paid or overdue invoice, decided before the handler with
 * `portal.pay` on the invoice. The contact's `Idempotency-Key` makes a repeat answer the same attempt (another invoice
 * or method with the same key is 422 `idempotency_key_reused`) and is the provider's idempotency key too, so a payment
 * is asked for once. One open attempt per invoice (409 `payment_in_progress`); the card must be active and of the
 * invoice's client group (422 `method_not_usable`). The provider's first answer is applied by [AttemptOutcomes]
 * (OP14): pending, declined at once (the attempt fails with the code, the invoice unchanged), or `requires_action` with
 * the provider's page for the customer's step. The outcome of a pending or requires-action attempt comes through the
 * signed webhook ([SavedMethodNotices]); until then the invoice is unchanged. The provider is called outside
 * the transaction; unreachable, the attempt fails with `provider_unavailable` and the answer is 503.
 */
class SavedMethodCharges(
    core: RecordCore,
    private val settlement: InvoiceSettlement,
    private val portal: PortalInvoiceService,
    private val parts: SavedMethodParts,
    private val outcomes: AttemptOutcomes,
) {
    private val store = core.store
    private val transactions = core.transactions
    private val clock = core.clock

    fun charge(
        caller: Caller,
        invoiceId: UUID,
        methodId: UUID,
        key: UUID,
    ): PaymentAttempt {
        val firm = caller.firmId
        if (!parts.flags.enabled(FeatureFlags.SAVED_METHODS, firm.toString(), caller.principal?.wsRoles.orEmpty())) {
            throw NotFoundException()
        }
        val plan = transactions.inFirm(firm) { plan(caller, invoiceId, methodId, key) }
        if (plan.repeat) return plan.attempt
        val provider = parts.providers.of(plan.attempt.provider) ?: parts.providers.default()
        val request =
            ChargeRequest(
                plan.attempt.id,
                plan.token,
                MethodKinds.CARD,
                plan.attempt.amount,
                plan.attempt.currency,
                key.toString(),
                plan.reference,
            )
        val result =
            try {
                provider.charge(request)
            } catch (e: ProviderUnavailableException) {
                transactions.inFirm(firm) {
                    parts.attempts.move(
                        firm,
                        plan.attempt.id,
                        AttemptChange(AttemptStatus.FAILED, clock.instant(), FailureReasons.PROVIDER_UNAVAILABLE),
                        AttemptStatus.AWAITING_PROVIDER,
                    )
                }
                throw e
            }
        return transactions.inFirm(firm) { outcomes.afterCharge(plan.attempt, result) }
    }

    /** The attempts of an invoice the contact may see, newest first (`portal.read` decided before the handler). */
    fun attempts(
        caller: Caller,
        invoiceId: UUID,
    ): List<PaymentAttempt> =
        transactions.inFirm(caller.firmId) {
            val invoice = portal.visible(caller, invoiceId)
            parts.attempts.ofInvoice(caller.firmId, invoice.id, MAX_LISTED)
        }

    private fun plan(
        caller: Caller,
        invoiceId: UUID,
        methodId: UUID,
        key: UUID,
    ): ChargePlan {
        val firm = caller.firmId
        parts.attempts.byKey(firm, key)?.let { earlier ->
            if (earlier.invoiceId != invoiceId || earlier.methodId != methodId) throw IdempotencyKeyReusedException()
            return ChargePlan(earlier, "", "", repeat = true)
        }
        portal.visible(caller, invoiceId)
        val invoice = store.reader.findForUpdate(InvoiceKind.table, firm, invoiceId)?.let(store.rows::toModel) ?: throw NotFoundException()
        val open = settlement.open(invoice)
        if (!InvoiceKind.isPayable(invoice) || open.signum() <= 0) throw TransitionNotAllowedException(invoice.status, InvoiceKind.PAID)
        val method = usableCard(firm, methodId, invoice)
        if (parts.attempts.openOf(firm, invoiceId) != null) throw PaymentInProgressException()
        val now = clock.instant()
        val attempt =
            PaymentAttempt(
                id = UUID.randomUUID(),
                firmId = firm,
                clientId = method.clientId,
                invoiceId = invoiceId,
                methodId = method.id,
                kind = AttemptKinds.CHARGE,
                status = AttemptStatus.PENDING,
                amount = open,
                currency = settlement.currencyOf(invoice),
                provider = method.provider,
                requestedBy = caller.actorId,
                createdAt = now,
                updatedAt = now,
                idempotencyKey = key,
            )
        try {
            parts.attempts.insert(attempt)
        } catch (_: DuplicateKeyException) {
            throw PaymentInProgressException()
        }
        val reference = invoice.data.path(InvoiceKind.NUMBER).asText(invoice.id.toString())
        return ChargePlan(attempt, method.providerToken ?: throw MethodNotUsableException(), reference, repeat = false)
    }

    private fun usableCard(
        firm: UUID,
        methodId: UUID,
        invoice: StoredRecord,
    ): SavedMethod {
        val method = parts.methods.find(firm, methodId) ?: throw MethodNotUsableException()
        val usable = method.status == MethodStatus.ACTIVE && method.kind == MethodKinds.CARD && method.clientId == invoice.clientId
        if (!usable) throw MethodNotUsableException()
        return method
    }

    /** An attempt about to go to the provider (or one made before with the same key: [repeat]). */
    private class ChargePlan(
        val attempt: PaymentAttempt,
        val token: String,
        val reference: String,
        val repeat: Boolean,
    )

    private companion object {
        const val MAX_LISTED = 20
    }
}
