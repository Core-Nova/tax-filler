package bg.taxfiller.billing.repository

import bg.taxfiller.billing.model.BillingSettings
import bg.taxfiller.billing.model.Checkout
import bg.taxfiller.billing.model.Payment
import bg.taxfiller.billing.model.PaymentQuery
import bg.taxfiller.billing.model.SweptInvoice
import java.math.BigDecimal
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** Payments of the firm's invoices. Every query filters by firm as well; row-level security is the second line. */
interface PaymentStore {
    fun insert(payment: Payment)

    /**
     * One page of [query] plus one row more, newest first. Payments of restricted clients are left out unless
     * [viewerSub] is assigned to them or [seeRestricted].
     */
    fun page(
        firmId: UUID,
        query: PaymentQuery,
        offset: Int,
        viewerSub: String,
        seeRestricted: Boolean,
    ): List<Payment>
}

/** Checkouts opened with the payment provider. */
interface CheckoutStore {
    fun insert(checkout: Checkout)

    /** An open checkout of [invoiceId] for exactly [amount] made at or after [since], to hand out again. */
    fun openFor(
        firmId: UUID,
        invoiceId: UUID,
        amount: BigDecimal,
        since: Instant,
    ): Checkout?

    /**
     * The checkout [id] with no firm bound, for the webhook: the transaction names the checkout (`app.checkout_id`),
     * which opens the select-only policy for that one row. Must run inside a transaction.
     */
    fun forWebhook(id: UUID): Checkout?

    /** The checkout locked for this transaction, in the bound firm. */
    fun findForUpdate(
        firmId: UUID,
        id: UUID,
    ): Checkout?

    fun markPaid(
        firmId: UUID,
        id: UUID,
    )
}

/** Provider events taken: a redelivery of the same event changes nothing. */
fun interface ProviderEvents {
    /** True the first time [eventId] of [provider] is seen in [firmId] (and remembers it). */
    fun firstTime(
        firmId: UUID,
        provider: String,
        eventId: String,
        at: Instant,
    ): Boolean
}

/** The firm's billing settings (none stored: the caller uses the defaults). */
interface SettingsStore {
    fun find(firmId: UUID): BillingSettings?

    fun save(
        firmId: UUID,
        settings: BillingSettings,
        by: String,
        at: Instant,
    )
}

/** What the overdue sweep finds across firms (no firm bound; `app.overdue_sweep` opens a read-only policy). */
fun interface OverdueSweepReader {
    /** Unpaid invoices whose due date plus their firm's `overdueDays` lies before [today]; at most [limit], earliest first. */
    fun overdue(
        today: LocalDate,
        limit: Int,
    ): List<SweptInvoice>
}

/** The reminders sent for invoices (`invoice_reminder`), read and written in the firm's transaction. */
interface ReminderStore {
    /** The times of the reminders of [invoiceId] at or after [since], newest first. */
    fun sentSince(
        firmId: UUID,
        invoiceId: UUID,
        since: Instant,
    ): List<Instant>

    fun add(
        firmId: UUID,
        invoiceId: UUID,
        sentAt: Instant,
        source: String,
    )
}
