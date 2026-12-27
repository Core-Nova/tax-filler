package bg.taxfiller.accounting.model.books

import java.math.BigDecimal
import java.time.LocalDate
import java.time.YearMonth
import java.util.UUID

/** An amount shown on the side it stands on; the other side is zero. */
data class Sides(
    val debit: BigDecimal,
    val credit: BigDecimal,
) {
    operator fun plus(other: Sides) = Sides(debit + other.debit, credit + other.credit)

    companion object {
        val NONE = Sides(BigDecimal.ZERO.setScale(2), BigDecimal.ZERO.setScale(2))

        /** The balance of [debit] less [credit]. */
        fun net(
            debit: BigDecimal,
            credit: BigDecimal,
        ): Sides {
            val balance = debit - credit
            return if (balance.signum() >= 0) Sides(balance, NONE.credit) else Sides(NONE.debit, balance.negate())
        }
    }
}

/** What an account did in a period: its balance before, what was entered, its balance after. */
data class TrialBalanceRow(
    val accountId: UUID,
    val code: String,
    val name: String,
    val type: AccountType,
    val role: AccountRole?,
    val taxTag: AccountTag?,
    val opening: Sides,
    val turnover: Sides,
    val closing: Sides,
)

/** The trial balance of posted entries; [balanced]: debit equals credit before, in and after the period. */
data class TrialBalance(
    val from: YearMonth,
    val to: YearMonth,
    val currency: String,
    val rows: List<TrialBalanceRow>,
    val opening: Sides,
    val turnover: Sides,
    val closing: Sides,
    val balanced: Boolean,
) {
    companion object {
        fun of(
            from: YearMonth,
            to: YearMonth,
            currency: String,
            rows: List<TrialBalanceRow>,
        ): TrialBalance {
            val opening = rows.fold(Sides.NONE) { sum, row -> sum + row.opening }
            val turnover = rows.fold(Sides.NONE) { sum, row -> sum + row.turnover }
            val closing = rows.fold(Sides.NONE) { sum, row -> sum + row.closing }
            val balanced = listOf(opening, turnover, closing).all { it.debit.compareTo(it.credit) == 0 }
            return TrialBalance(from, to, currency, rows, opening, turnover, closing, balanced)
        }
    }
}

/** One line of the general ledger; [balance] is the account's after it, debit less credit. */
data class LedgerRow(
    val entryId: UUID,
    val lineNo: Int,
    val number: Int,
    val date: LocalDate,
    val description: String,
    val documentNumber: String?,
    val source: String,
    val partnerId: String?,
    val partnerName: String?,
    /** The numbers of the accounts on the other side of the entry. */
    val against: List<String>,
    val debit: BigDecimal,
    val credit: BigDecimal,
    val balance: BigDecimal,
)

/** A page of the general ledger of one account. */
data class AccountLedger(
    val accountId: UUID,
    val code: String,
    val name: String,
    val from: YearMonth,
    val to: YearMonth,
    val currency: String,
    val opening: Sides,
    val turnover: Sides,
    val closing: Sides,
    val rows: List<LedgerRow>,
    val nextCursor: String?,
)

/** A line of a receivable or payable account that is not settled in full. Amounts are debit less credit. */
data class OpenItem(
    val ref: LineRef,
    val accountId: UUID,
    val accountCode: String,
    val partnerId: String?,
    val partnerName: String?,
    val partnerKey: String,
    val documentNumber: String?,
    val date: LocalDate,
    val dueOn: LocalDate?,
    val amount: BigDecimal,
    val remaining: BigDecimal,
)

/** An open item [days] after the day it was due (or, without one, after its date); [band] groups the ages. */
data class AgedItem(
    val item: OpenItem,
    val days: Long,
    val band: String,
)

/** What one partner owes ([total] over zero) or is owed, by age. */
data class PartnerItems(
    val partnerId: String?,
    val partnerName: String?,
    val total: BigDecimal,
    val bands: Map<String, BigDecimal>,
    val items: List<AgedItem>,
)

/** The open items of a company on a day. */
data class OpenItems(
    val asOf: LocalDate,
    val currency: String,
    val receivable: BigDecimal,
    val payable: BigDecimal,
    val partners: List<PartnerItems>,
)

/** One figure of the year: a tag and what the accounts with it hold. */
data class TagAmount(
    val tag: AccountTag,
    val amount: BigDecimal,
    val accounts: List<String>,
)

/** Depreciation of a year on both sides; [notChecked] names what no rule pack confirmed yet. */
data class YearDepreciation(
    val accounting: BigDecimal,
    val tax: BigDecimal,
    val notChecked: List<String>,
)

/** What the yearly closing and the corporate return start from. Entries that only carry the result over are left out. */
data class YearFigures(
    val year: Int,
    val currency: String,
    val income: BigDecimal,
    val expense: BigDecimal,
    val result: BigDecimal,
    /** Income and expense were carried to the account of the result. */
    val resultCarried: Boolean,
    val assets: BigDecimal,
    val liabilities: BigDecimal,
    val equity: BigDecimal,
    val tags: List<TagAmount>,
    val depreciation: YearDepreciation,
    val accounts: List<TrialBalanceRow>,
)
