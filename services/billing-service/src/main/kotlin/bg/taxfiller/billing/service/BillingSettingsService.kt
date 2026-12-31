package bg.taxfiller.billing.service

import bg.taxfiller.billing.model.BillingSettings
import bg.taxfiller.billing.model.Caller
import bg.taxfiller.billing.model.FirmSettings
import bg.taxfiller.billing.model.InvoicePolicy
import bg.taxfiller.billing.model.SeriesStartedException
import bg.taxfiller.billing.model.SettingsChange
import bg.taxfiller.billing.repository.InvoiceNumberSeries
import bg.taxfiller.billing.repository.SettingsStore
import java.time.Clock
import java.util.UUID

/**
 * The firm's billing settings: read by anyone with `invoice.read`, changed with `firm.manage` (both decided before the
 * handler). A firm that saved none has the defaults: the configured payment term, no pause, overdue the day after the
 * due date, numbers from 1, direct debits pre-notified 14 days ahead `[verify]`. The first number changes only until the series gave one (422 `series_started`), under the
 * series' lock so it cannot cross the firm's first issue `[verify]`.
 */
class BillingSettingsService(
    private val store: SettingsStore,
    private val series: InvoiceNumberSeries,
    private val transactions: FirmTransactions,
    private val policy: InvoicePolicy,
    private val clock: Clock,
) : FirmSettings {
    /** In the caller's transaction (the firm bound): the stored settings, else the defaults. */
    override fun of(firmId: UUID): BillingSettings = store.find(firmId) ?: defaults()

    fun get(caller: Caller): BillingSettings =
        transactions.inFirm(caller.firmId) { of(caller.firmId).copy(seriesStarted = series.started(caller.firmId)) }

    fun change(
        caller: Caller,
        change: SettingsChange,
    ): BillingSettings =
        transactions.inFirm(caller.firmId) {
            val firm = caller.firmId
            val current = of(firm)
            val first = change.firstInvoiceNumber
            if (first != null && first != current.firstInvoiceNumber) {
                series.lock(firm)
                if (series.started(firm)) throw SeriesStartedException()
            }
            val next =
                BillingSettings(
                    paymentTermDays = change.paymentTermDays ?: current.paymentTermDays,
                    pauseOnOverdue = change.pauseOnOverdue ?: current.pauseOnOverdue,
                    overdueDays = change.overdueDays ?: current.overdueDays,
                    firstInvoiceNumber = first ?: current.firstInvoiceNumber,
                    debitNoticeDays = change.debitNoticeDays ?: current.debitNoticeDays,
                    issuer = change.issuer ?: current.issuer,
                    vatRegistered = change.vatRegistered ?: current.vatRegistered,
                    noVatReason = if (change.noVatReason == null) current.noVatReason else change.noVatReason.ifBlank { null },
                )
            store.save(firm, next, caller.actorId, clock.instant())
            next.copy(seriesStarted = series.started(firm))
        }

    private fun defaults(): BillingSettings = BillingSettings(policy.paymentTermDays.toInt(), false, 0, 1)
}
