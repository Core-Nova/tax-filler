package bg.taxfiller.accounting.service.vat

import bg.taxfiller.accounting.model.Stored
import bg.taxfiller.accounting.model.profile.ProfileData
import bg.taxfiller.accounting.model.vat.EntryStatus
import bg.taxfiller.accounting.model.vat.Ledger
import bg.taxfiller.accounting.model.vat.LedgerSummary
import bg.taxfiller.accounting.model.vat.MissingCodes
import bg.taxfiller.accounting.model.vat.MissingItem
import bg.taxfiller.accounting.model.vat.PeriodStatus
import bg.taxfiller.accounting.model.vat.VatPeriod
import bg.taxfiller.accounting.repository.vat.LedgerStore
import bg.taxfiller.accounting.repository.vat.PeriodStore

/** What this service itself can say about a month: its counts and sums, and what is still missing. */
class MonthChecks(
    private val ledgers: LedgerStore,
    private val periods: PeriodStore,
) {
    /** Both ledgers of the month, in the caller's transaction. */
    fun summaries(period: Stored<VatPeriod>): Map<Ledger, LedgerSummary> {
        val counts = ledgers.statusCounts(period.firmId, period.id)
        val totals = ledgers.totals(period.firmId, period.id)
        val duplicates = ledgers.openDuplicates(period.firmId, period.id)
        return Ledger.entries.associateWith { ledger ->
            LedgerSummary(counts[ledger].orEmpty(), duplicates[ledger] ?: 0, totals[ledger].orEmpty())
        }
    }

    /** What the month still needs; the blocking ones must be gone before it can be checked. */
    fun missing(
        period: Stored<VatPeriod>,
        profile: ProfileData?,
        summaries: Map<Ledger, LedgerSummary>,
    ): List<MissingItem> {
        val drafts = summaries.values.sumOf { it.counts[EntryStatus.DRAFT] ?: 0 }
        val duplicates = summaries.values.sumOf { it.duplicates }
        val month = period.data.month
        return listOfNotNull(
            MissingItem(MissingCodes.DRAFT_ENTRIES, drafts).takeIf { drafts > 0 },
            MissingItem(MissingCodes.DUPLICATE_ENTRIES, duplicates).takeIf { duplicates > 0 },
            MissingItem(MissingCodes.NO_ENTRIES, blocking = false).takeIf { summaries.values.all { it.counts.isEmpty() } },
            MissingItem(MissingCodes.REPRESENTATIVE, blocking = false).takeIf { profile?.representativeIn(month) == null },
            MissingItem(MissingCodes.PREVIOUS_MONTH_OPEN, blocking = false).takeIf { previousOpen(period) },
        )
    }

    private fun previousOpen(period: Stored<VatPeriod>): Boolean {
        val before = periods.ofMonth(period.firmId, period.entityId, period.data.month.minusMonths(1)) ?: return false
        return before.status !in setOf(PeriodStatus.CLOSED, PeriodStatus.FILED)
    }
}
