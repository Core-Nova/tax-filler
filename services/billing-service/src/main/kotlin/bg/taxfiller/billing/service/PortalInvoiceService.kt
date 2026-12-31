package bg.taxfiller.billing.service

import bg.taxfiller.billing.model.BillingPermissions
import bg.taxfiller.billing.model.Caller
import bg.taxfiller.billing.model.Checkout
import bg.taxfiller.billing.model.CheckoutLinkView
import bg.taxfiller.billing.model.CheckoutRequest
import bg.taxfiller.billing.model.InvoiceKind
import bg.taxfiller.billing.model.PaymentProviders
import bg.taxfiller.billing.model.RecordPageView
import bg.taxfiller.billing.model.RecordView
import bg.taxfiller.billing.model.StoredRecord
import bg.taxfiller.billing.repository.CheckoutStore
import bg.taxfiller.billing.repository.PortalDirectory
import bg.taxfiller.billing.repository.PortalInvoices
import bg.taxfiller.records.TransitionNotAllowedException
import bg.taxfiller.security.authz.Decision
import bg.taxfiller.security.authz.Permission
import bg.taxfiller.security.authz.Resource
import bg.taxfiller.security.authz.ResourceTypes
import bg.taxfiller.security.authz.Subjects
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.authz.PermissionGuard
import java.math.BigDecimal
import java.time.Duration
import java.util.UUID

/** What the portal's invoices read and open: the access projection, the invoice pages, checkouts and the providers. */
data class PortalParts(
    val guard: PermissionGuard,
    val directory: PortalDirectory,
    val invoices: PortalInvoices,
    val checkouts: CheckoutStore,
    val providers: PaymentProviders,
    /** How long an open checkout of the same invoice and amount is handed out again. */
    val checkoutReuse: Duration,
)

/**
 * Invoices as a client's portal contact sees them: never drafts, only of the client groups they have portal access to
 * (each decided with `portal.read`) and of the entities their access names (all when it names none), with no actions.
 * The list is decided here (a member is 403 `permission_missing`); one invoice and its checkout were decided before the
 * handler (`portal.read`, `portal.pay` on the invoice's client group), and a draft or an entity the access does not name
 * is 404 here. The checkout is opened with the payment provider for what is still open on an issued, part paid or
 * overdue invoice (409 `transition_not_allowed` otherwise); the provider is called outside the transaction.
 */
class PortalInvoiceService(
    core: RecordCore,
    private val settlement: InvoiceSettlement,
    private val parts: PortalParts,
) {
    private val store = core.store
    private val transactions = core.transactions
    private val views = core.views
    private val clock = core.clock

    fun list(
        caller: Caller,
        limit: Int,
        cursor: String?,
    ): RecordPageView {
        val checked = OffsetCursor.checkedLimit(limit)
        val offset = OffsetCursor.offsetOf(cursor)
        val principal = caller.principal ?: throw NotFoundException()
        if (!caller.isContact) parts.guard.require(principal, Permission.PORTAL_READ, firmResource(caller))
        return transactions.inFirm(caller.firmId) {
            val grants = parts.directory.grants(caller.firmId, caller.sub).filter { readable(caller, it.clientId) }
            val rows = parts.invoices.page(caller.firmId, grants, offset, checked)
            val items = rows.take(checked).map { portalView(store.rows.toModel(it)) }
            RecordPageView(items, if (rows.size > checked) OffsetCursor.of(offset + checked) else null, null)
        }
    }

    fun get(
        caller: Caller,
        id: UUID,
    ): RecordView = transactions.inFirm(caller.firmId) { portalView(visible(caller, id)) }

    fun checkout(
        caller: Caller,
        id: UUID,
    ): CheckoutLinkView {
        val plan =
            transactions.inFirm(caller.firmId) {
                val invoice = visible(caller, id)
                if (!InvoiceKind.isPayable(invoice)) throw TransitionNotAllowedException(invoice.status, InvoiceKind.PAID)
                val open = settlement.open(invoice)
                if (open.signum() <= 0) throw TransitionNotAllowedException(invoice.status, InvoiceKind.PAID)
                val reused = parts.checkouts.openFor(caller.firmId, invoice.id, open, clock.instant().minus(parts.checkoutReuse))
                CheckoutPlan(invoice, open, reused)
            }
        val reused = plan.reused ?: return open(caller, plan.invoice, plan.amount)
        return CheckoutLinkView(reused.amount, reused.currency, reused.checkoutUrl)
    }

    private fun open(
        caller: Caller,
        invoice: StoredRecord,
        amount: BigDecimal,
    ): CheckoutLinkView {
        val provider = parts.providers.default()
        val currency = settlement.currencyOf(invoice)
        val id = UUID.randomUUID()
        val reference = invoice.data.path(InvoiceKind.NUMBER).asText(invoice.id.toString())
        val started = provider.startCheckout(CheckoutRequest(id, amount, currency, reference))
        val checkout =
            Checkout(
                id,
                caller.firmId,
                invoice.id,
                invoice.clientId ?: error("an invoice always has a client group"),
                provider.name,
                started.providerRef,
                amount,
                currency,
                started.url,
                Checkout.OPEN,
                caller.sub,
                clock.instant(),
            )
        transactions.inFirm(caller.firmId) { parts.checkouts.insert(checkout) }
        return CheckoutLinkView(amount, currency, started.url)
    }

    /** The invoice [id] if the contact's access covers it: never a draft, only an entity the access names (else 404). */
    internal fun visible(
        caller: Caller,
        id: UUID,
    ): StoredRecord {
        val invoice = store.reader.find(InvoiceKind.table, caller.firmId, id)?.let(store.rows::toModel) ?: throw NotFoundException()
        if (invoice.status == InvoiceKind.DRAFT) throw NotFoundException()
        val entity = PaymentService.entityOf(invoice)
        val covered =
            parts.directory
                .grants(caller.firmId, caller.sub)
                .any { it.clientId == invoice.clientId && it.covers(entity) }
        if (!covered) throw NotFoundException()
        return invoice
    }

    /** Whether the contact may read client group [clientId] (decided, so a deactivated contact sees nothing). */
    private fun readable(
        caller: Caller,
        clientId: UUID,
    ): Boolean {
        val principal = caller.principal ?: return false
        val decision =
            parts.guard.decide(
                Subjects.of(principal),
                listOf(Permission.fromKey(BillingPermissions.PORTAL_READ)!!),
                ClientReferences.resourceOf(caller.firmId, clientId),
            )
        return decision is Decision.Allow
    }

    private fun portalView(record: StoredRecord): RecordView {
        val shown = record.copy(data = record.data.deepCopy().apply { remove(FIRM_ONLY) })
        val view = views.view(InvoiceKind, Caller.system(record.firmId), shown)
        return view.copy(actions = emptyList())
    }

    private fun firmResource(caller: Caller): Resource =
        Resource(ResourceTypes.FIRM, caller.firmId.toString(), owner = null, firm = caller.firmId.toString())

    private companion object {
        /** What the firm sees of its own work on an invoice and a client does not. */
        val FIRM_ONLY = listOf(InvoiceKind.WARNINGS, InvoiceKind.CREDITED_LINES)
    }

    /** A checkout about to be made: the invoice, what is open on it, and an open checkout for that amount to hand out again. */
    private class CheckoutPlan(
        val invoice: StoredRecord,
        val amount: BigDecimal,
        val reused: Checkout?,
    )
}
