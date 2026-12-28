package bg.taxfiller.billing.repository

import bg.taxfiller.billing.model.MethodDetails
import bg.taxfiller.billing.model.PaymentAttempt
import bg.taxfiller.billing.model.SavedMethod
import java.math.BigDecimal
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** Saved payment methods of client groups (AF40). Every query filters by firm as well; row-level security is the second line. */
interface SavedMethodStore {
    fun insert(method: SavedMethod)

    fun find(
        firmId: UUID,
        id: UUID,
    ): SavedMethod?

    /** The method locked for this transaction, in the bound firm. */
    fun findForUpdate(
        firmId: UUID,
        id: UUID,
    ): SavedMethod?

    /**
     * The method [id] with no firm bound, for the webhook: the transaction names it (`app.payment_method_id`), which
     * opens the select-only policy for that one row. Must run inside a transaction.
     */
    fun forWebhook(id: UUID): SavedMethod?

    /** The active method of [kind] of client group [clientId], if any. */
    fun active(
        firmId: UUID,
        clientId: UUID,
        kind: String,
    ): SavedMethod?

    /** The active methods of the client groups [clientIds], newest first. */
    fun activeOf(
        firmId: UUID,
        clientIds: Collection<UUID>,
    ): List<SavedMethod>

    /** The provider confirmed the method: it becomes active with [details]. */
    fun activate(
        firmId: UUID,
        id: UUID,
        details: MethodDetails,
        at: Instant,
    )

    /** The method is no longer used (removed by a contact, replaced by a newer one or refused by the provider). */
    fun remove(
        firmId: UUID,
        id: UUID,
        by: String,
        at: Instant,
    )
}

/** Payments of invoices with saved methods: charges and direct-debit collections (AF40). */
interface AttemptStore {
    fun insert(attempt: PaymentAttempt)

    /** The attempt the contact's [key] made before, if any (idempotent retries). */
    fun byKey(
        firmId: UUID,
        key: UUID,
    ): PaymentAttempt?

    /** The attempt [id] with no firm bound, for the webhook (`app.payment_attempt_id`). Must run inside a transaction. */
    fun attemptForWebhook(id: UUID): PaymentAttempt?

    fun attemptForUpdate(
        firmId: UUID,
        id: UUID,
    ): PaymentAttempt?

    /** The scheduled, pending or requires-action attempt of [invoiceId], if any (at most one at a time). */
    fun openOf(
        firmId: UUID,
        invoiceId: UUID,
    ): PaymentAttempt?

    /** The attempts of [invoiceId], newest first, at most [limit]. */
    fun ofInvoice(
        firmId: UUID,
        invoiceId: UUID,
        limit: Int,
    ): List<PaymentAttempt>

    /**
     * Moves the attempt as [change] says when its status is one of [from]; false when it is not (any more): another
     * replica or the provider's webhook was first, and the caller does nothing further with it.
     */
    fun move(
        firmId: UUID,
        id: UUID,
        change: AttemptChange,
        from: Set<String>,
    ): Boolean

    /** Scheduled collections whose day has come, earliest first. */
    fun collectionsDue(
        firmId: UUID,
        today: LocalDate,
        limit: Int,
    ): List<PaymentAttempt>

    /** Cancels the scheduled collections of [methodId] with [reason]; returns how many. */
    fun cancelScheduled(
        firmId: UUID,
        methodId: UUID,
        reason: String,
        at: Instant,
    ): Int
}

/** An attempt's move: its new [status] at [at], with [reason] for a failure or cancellation, [providerRef] once the provider answered. */
data class AttemptChange(
    val status: String,
    val at: Instant,
    val reason: String? = null,
    val providerRef: String? = null,
    val amount: BigDecimal? = null,
    /** OP14: the provider's page for the customer's extra step; kept only while the attempt is `requires_action`. */
    val actionUrl: String? = null,
)

/** What the direct-debit sweep reads (AF40). */
interface DebitSweepReader {
    /** With no firm bound (`app.debit_sweep` opens a read-only policy): firms with an active mandate or a scheduled collection. */
    fun firms(limit: Int): List<UUID>

    /**
     * In the bound firm: issued, part paid or overdue invoices (never credit notes) of client groups with an active
     * mandate that have a due date, no open attempt and no collection yet except cancelled ones (a failed one is not
     * tried again by itself).
     */
    fun uncollected(
        firmId: UUID,
        limit: Int,
    ): List<UUID>
}
