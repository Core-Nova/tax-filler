package bg.taxfiller.billing.service

import bg.taxfiller.billing.event.BillingEventRecorder
import bg.taxfiller.billing.event.NotifyCommand
import bg.taxfiller.billing.model.AttemptKinds
import bg.taxfiller.billing.model.AttemptStatus
import bg.taxfiller.billing.model.Caller
import bg.taxfiller.billing.model.ChargeRequest
import bg.taxfiller.billing.model.FailureReasons
import bg.taxfiller.billing.model.FeatureFlags
import bg.taxfiller.billing.model.FirmSettings
import bg.taxfiller.billing.model.InvoiceKind
import bg.taxfiller.billing.model.MethodKinds
import bg.taxfiller.billing.model.MethodStatus
import bg.taxfiller.billing.model.PaymentAttempt
import bg.taxfiller.billing.model.PaymentProviders
import bg.taxfiller.billing.model.ProviderUnavailableException
import bg.taxfiller.billing.model.StoredRecord
import bg.taxfiller.billing.repository.AttemptChange
import bg.taxfiller.billing.repository.AttemptStore
import bg.taxfiller.billing.repository.DebitSweepReader
import bg.taxfiller.billing.repository.PortalDirectory
import bg.taxfiller.billing.repository.SavedMethodStore
import bg.taxfiller.messaging.RecipientAudience
import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.RecordRef
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID

/** What the direct-debit sweep works with besides the record core. */
data class DebitParts(
    val found: DebitSweepReader,
    val methods: SavedMethodStore,
    val attempts: AttemptStore,
    val settlement: InvoiceSettlement,
    val settings: FirmSettings,
    val directory: PortalDirectory,
    val events: BillingEventRecorder,
    val providers: PaymentProviders,
    val flags: FeatureFlags,
    /** The provider's first answer to a collection (OP14): pending, or failed at once. */
    val outcomes: AttemptOutcomes,
)

/**
 * Direct-debit collections (AF40, `billing.direct_debit` and `firm.billing` per firm). Each pass, for every firm with an
 * active mandate or a scheduled collection (found through the sweep's read-only policy):
 *
 * 1. **Schedule**: an issued, part paid or overdue invoice of a client group with an active mandate and no collection
 *    yet gets one for what is open, on its due date but never sooner than the firm's `debitNoticeDays` `[verify]` from
 *    today; the pre-notification goes out at once (`notify.requested` `billing.invoice.debit_notice` to the group's portal
 *    contacts, ids only: the portal shows the amount and the day) and the invoice's history gets `debit_scheduled`.
 * 2. **Collect**: a scheduled collection whose day has come is asked of the provider (off-session, the attempt id as
 *    idempotency key) for what is still open, never more than was notified; a removed mandate, or an invoice paid or
 *    credited meanwhile, cancels it. The provider unreachable leaves it scheduled for the next pass. The outcome comes
 *    through the webhook ([SavedMethodNotices]); a failed collection is not tried again by itself.
 *
 * Every change runs in a transaction bound to the invoice's firm; the provider is called outside it.
 */
class DirectDebitSweepService(
    core: RecordCore,
    private val parts: DebitParts,
) {
    private val store = core.store
    private val transactions = core.transactions
    private val clock = core.clock

    /** One pass over at most [limit] firms; returns how many collections were scheduled and how many asked for. */
    fun runOnce(limit: Int): Int {
        val today = LocalDate.now(clock.withZone(SOFIA))
        val firms = transactions.withoutFirm { parts.found.firms(limit) }
        return firms.filter(::enabled).sumOf { firm ->
            val scheduled = transactions.inFirm(firm) { schedule(firm, today, limit) }
            val due = transactions.inFirm(firm) { prepare(firm, today, limit) }
            scheduled + due.count { collect(firm, it) }
        }
    }

    private fun schedule(
        firm: UUID,
        today: LocalDate,
        limit: Int,
    ): Int {
        val notice =
            parts.settings
                .of(firm)
                .debitNoticeDays
                .toLong()
        return parts.found.uncollected(firm, limit).count { invoiceId ->
            val invoice = store.reader.findForUpdate(InvoiceKind.table, firm, invoiceId)?.let(store.rows::toModel)
            invoice != null && scheduleOne(invoice, today.plusDays(notice), today)
        }
    }

    private fun scheduleOne(
        invoice: StoredRecord,
        earliest: LocalDate,
        today: LocalDate,
    ): Boolean {
        val firm = invoice.firmId
        val clientId = invoice.clientId ?: return false
        val open = parts.settlement.open(invoice)
        val due =
            invoice.data
                .path(InvoiceKind.DUE_DATE)
                .asText(null)
                ?.let { runCatching { LocalDate.parse(it) }.getOrNull() }
        if (!InvoiceKind.isPayable(invoice) || open.signum() <= 0 || due == null) return false
        val mandate = parts.methods.active(firm, clientId, MethodKinds.DIRECT_DEBIT) ?: return false
        val now = clock.instant()
        val attempt =
            PaymentAttempt(
                id = UUID.randomUUID(),
                firmId = firm,
                clientId = clientId,
                invoiceId = invoice.id,
                methodId = mandate.id,
                kind = AttemptKinds.COLLECTION,
                status = AttemptStatus.SCHEDULED,
                amount = open,
                currency = parts.settlement.currencyOf(invoice),
                provider = mandate.provider,
                requestedBy = Caller.system(firm).actorId,
                createdAt = now,
                updatedAt = now,
                collectOn = maxOf(due, earliest),
                notifiedOn = today,
            )
        parts.attempts.insert(attempt)
        store.activity.add(
            RecordRef(firm, InvoiceKind.type, invoice.id),
            HistoryLine(now, Caller.system(firm).actorId, HistoryKind.SYSTEM, note = SCHEDULED_NOTE),
        )
        val contacts = parts.directory.contacts(firm, clientId, PaymentService.entityOf(invoice))
        if (contacts.isNotEmpty()) {
            val refs = mapOf(PaymentService.INVOICE_ID to invoice.id.toString(), PaymentService.CLIENT_ID to clientId.toString())
            parts.events.notifyRequested(null, NotifyCommand(firm, DEBIT_NOTICE_EVENT, contacts, refs, RecipientAudience.CONTACT))
        }
        return true
    }

    /** The collections due today made pending (or cancelled), with what the provider needs for each. */
    private fun prepare(
        firm: UUID,
        today: LocalDate,
        limit: Int,
    ): List<DueCollection> =
        parts.attempts.collectionsDue(firm, today, limit).mapNotNull { attempt ->
            val now = clock.instant()
            val mandate = parts.methods.find(firm, attempt.methodId)
            val invoice = store.reader.findForUpdate(InvoiceKind.table, firm, attempt.invoiceId)?.let(store.rows::toModel)
            val open = invoice?.takeIf(InvoiceKind::isPayable)?.let(parts.settlement::open)
            val token = mandate?.providerToken
            when {
                mandate?.status != MethodStatus.ACTIVE || token == null -> {
                    parts.attempts.move(
                        firm,
                        attempt.id,
                        AttemptChange(AttemptStatus.CANCELLED, now, FailureReasons.METHOD_REMOVED),
                        AttemptStatus.WAITING,
                    )
                    null
                }
                invoice == null || open == null || open.signum() <= 0 -> {
                    parts.attempts.move(firm, attempt.id, AttemptChange(AttemptStatus.CANCELLED, now), AttemptStatus.WAITING)
                    null
                }
                else -> {
                    val amount = open.min(attempt.amount)
                    val change = AttemptChange(AttemptStatus.PENDING, now, amount = amount)
                    val mine = parts.attempts.move(firm, attempt.id, change, AttemptStatus.WAITING)
                    val reference = invoice.data.path(InvoiceKind.NUMBER).asText(invoice.id.toString())
                    if (mine) DueCollection(attempt.copy(amount = amount, status = AttemptStatus.PENDING), token, reference) else null
                }
            }
        }

    private fun collect(
        firm: UUID,
        due: DueCollection,
    ): Boolean {
        val attempt = due.attempt
        val provider = parts.providers.of(attempt.provider) ?: parts.providers.default()
        val request =
            ChargeRequest(
                attempt.id,
                due.token,
                MethodKinds.DIRECT_DEBIT,
                attempt.amount,
                attempt.currency,
                attempt.id.toString(),
                due.reference,
            )
        return try {
            val result = provider.charge(request)
            transactions.inFirm(firm) { parts.outcomes.afterCharge(attempt, result) }
            true
        } catch (_: ProviderUnavailableException) {
            val again = AttemptChange(AttemptStatus.SCHEDULED, clock.instant())
            transactions.inFirm(firm) { parts.attempts.move(firm, attempt.id, again, AttemptStatus.AWAITING_PROVIDER) }
            false
        }
    }

    private fun enabled(firm: UUID): Boolean {
        val key = firm.toString()
        return parts.flags.enabled(FeatureFlags.BILLING, key, emptySet()) && parts.flags.enabled(FeatureFlags.DIRECT_DEBIT, key, emptySet())
    }

    /** A collection on its way to the provider: the attempt, the mandate's token and the invoice number. */
    private class DueCollection(
        val attempt: PaymentAttempt,
        val token: String,
        val reference: String,
    )

    companion object {
        /** The notification key of a direct-debit pre-notification, to the client group's portal contacts. */
        const val DEBIT_NOTICE_EVENT = "billing.invoice.debit_notice"
        private const val SCHEDULED_NOTE = "debit_scheduled"
        private val SOFIA: ZoneId = ZoneId.of("Europe/Sofia")
    }
}
