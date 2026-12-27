package bg.taxfiller.accounting.service.books

import bg.taxfiller.accounting.mapper.RecordRowMapper
import bg.taxfiller.accounting.model.Stored
import bg.taxfiller.accounting.model.books.AccountRole
import bg.taxfiller.accounting.model.books.BookHome
import bg.taxfiller.accounting.model.books.BookPeriod
import bg.taxfiller.accounting.model.books.BookPeriodKind
import bg.taxfiller.accounting.model.books.ChecklistItem
import bg.taxfiller.accounting.model.books.TrialBalance
import bg.taxfiller.accounting.model.month.MonthStatus
import bg.taxfiller.accounting.repository.books.BookCheckStore
import java.time.YearMonth

/**
 * The closing checklist: what the service can count, and for a year the points only a person can confirm. A blocking point
 * must be gone before the period is checked; the others are said and left to the person.
 */
class BookChecks(
    private val counts: BookCheckStore,
    private val periods: BookPeriodStores,
    private val rows: RecordRowMapper<BookPeriod>,
    private val assets: AssetBook,
) {
    fun of(
        kind: BookPeriodKind,
        period: Stored<BookPeriod>,
        balance: TrialBalance,
    ): List<ChecklistItem> {
        val home = BookHome(period.firmId, period.clientId, period.entityId)
        val shared = counted(home, balance)
        return if (kind == BookPeriodKind.MONTH) shared + previous(home, period) else shared + ofYear(home, period, balance)
    }

    private fun counted(
        home: BookHome,
        balance: TrialBalance,
    ): List<ChecklistItem> {
        val from = balance.from.atDay(1)
        val to = balance.to.atEndOfMonth()
        val cash = balance.rows.count { it.role == AccountRole.CASH && it.closing.credit.signum() > 0 }
        return listOf(
            ChecklistItem("draft_entries", counts.drafts(home, to)),
            ChecklistItem("not_balanced", if (balance.balanced) 0 else 1),
            ChecklistItem("negative_cash", cash),
            ChecklistItem("vat_unposted", counts.vatUnposted(home, balance.from, balance.to), blocking = false),
            ChecklistItem("payroll_unposted", counts.payrollUnposted(home, balance.from, balance.to), blocking = false),
            ChecklistItem("bank_unmatched", counts.bankUnmatched(home, from, to), blocking = false),
            ChecklistItem("depreciation_due", assets.due(home, balance.to).size, blocking = false),
            ChecklistItem("accounts_unconfirmed", counts.unconfirmedAccounts(home, to), blocking = false),
        ).filter { it.count > 0 }
    }

    /** Every earlier month that has entries must be closed first. */
    private fun previous(
        home: BookHome,
        period: Stored<BookPeriod>,
    ): List<ChecklistItem> {
        val open = openMonths(home, period.data.month.minusMonths(1))
        return listOf(ChecklistItem("previous_open", open)).filter { it.count > 0 }
    }

    private fun ofYear(
        home: BookHome,
        period: Stored<BookPeriod>,
        balance: TrialBalance,
    ): List<ChecklistItem> {
        val open = openMonths(home, period.data.month)
        val left = BookReadService.resultLeft(balance.rows).size
        val points = CONFIRMED_BY_PERSON.filter { it !in period.data.confirmed }.map { ChecklistItem(it, blocking = false) }
        return listOf(ChecklistItem("months_open", open), ChecklistItem("result_not_carried", left, blocking = false))
            .filter { it.count > 0 } + points
    }

    /** How many months with entries up to [last] are not closed. */
    private fun openMonths(
        home: BookHome,
        last: YearMonth,
    ): Int {
        val closed =
            periods.months
                .ofEntity(home.firmId, home.entityId)
                .filter { it.status == MonthStatus.CLOSED }
                .map { rows.toModel(it).data.month }
                .toSet()
        return counts.monthsWithEntries(home, last).count { it !in closed }
    }

    companion object {
        /** The points of a year only a person can say. */
        val CONFIRMED_BY_PERSON =
            listOf(
                "confirm_inventory",
                "confirm_balances",
                "confirm_receivables",
                "confirm_provisions",
                "confirm_currency",
                "confirm_cut_off",
                "confirm_unpaid_fees",
                "confirm_private_use",
                "confirm_tax_plan",
                "confirm_losses",
            )
    }
}
