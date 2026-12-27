package bg.taxfiller.engine.rules.payroll

import bg.taxfiller.engine.model.Amounts
import bg.taxfiller.engine.model.Declaration6Column
import bg.taxfiller.engine.model.PayrollAccountSum
import bg.taxfiller.engine.model.PayrollDeclarationsInput
import java.math.BigDecimal
import java.time.LocalDate
import java.time.YearMonth

/** The field numbers of declaration 6 the rules speak of. */
object D6 {
    const val SOCIAL = "10"
    const val TEACHERS = "11"
    const val UNIVERSAL = "12"
    const val PROFESSIONAL = "13"
    const val HEALTH = "14"
    const val TAX = "16"
    const val ADVANCE_TAX = "17"
    const val CORRECTION = "7"
    const val PAYMENT_KIND = "8"
    const val PERIOD = "9"
    const val DATE = "18"

    /** The day contributions are due, which dates pay that was not accrued. */
    const val DUE_DAY = 25
}

/** The sums of declaration 6 from the rows of declaration 1 (TX11): every product rounded, then added, as the tax authority does. */
class Declaration6Builder(
    private val pack: PayrollPack,
    private val input: PayrollDeclarationsInput,
) {
    private val month = YearMonth.parse(input.period)
    private val paidIn = input.paidIn?.let(YearMonth::parse) ?: month

    fun build(rows: List<DeclarationRow>): List<Declaration6Column> {
        val live = rows.filterNot { it.deletion }
        val (civil, employed) = live.partition { it.kind == D1.CIVIL_KIND }
        val (late, regular) = employed.partition { it.source.entry.latePaidOn != null }
        val lateColumns =
            late
                .groupBy { requireNotNull(it.source.entry.latePaidOn) }
                .map { (date, group) -> column(PaymentRole.LATE_PAY, month, sums(group), date) }
        val columns =
            listOf(
                column(PaymentRole.CIVIL, month, sums(civil), paidIn.atEndOfMonth()),
                column(PaymentRole.PAY, month, sums(regular), payDate()),
            ) + lateColumns + taxes(live)
        return columns
            .filter { column -> column.amounts.values.any { it.signum() != 0 } }
            .sortedWith(compareBy({ it.date }, { it.paymentKind }))
    }

    private fun payDate(): LocalDate = if (input.notAccrued) month.plusMonths(1).atDay(D6.DUE_DAY) else paidIn.atEndOfMonth()

    private fun taxes(rows: List<DeclarationRow>): List<Declaration6Column> {
        val paid = input.taxPaid ?: return listOf(taxColumn(paidIn, rows.sumOf { it.amountOrZero(D1.TAX) }, BigDecimal.ZERO))
        return paid.map { taxColumn(YearMonth.parse(it.month), it.withheld, it.advance) }
    }

    private fun taxColumn(
        withheldIn: YearMonth,
        withheld: BigDecimal,
        advance: BigDecimal,
    ) = column(PaymentRole.TAX, withheldIn, mapOf(D6.TAX to withheld, D6.ADVANCE_TAX to advance), withheldIn.atEndOfMonth())

    private fun column(
        role: PaymentRole,
        period: YearMonth,
        amounts: Map<String, BigDecimal>,
        date: LocalDate,
    ) = Declaration6Column(
        paymentKind =
            pack.declarations.paymentKinds
                .first { it.role == role }
                .code,
        period = "$period",
        amounts = amounts.filterValues { it.signum() != 0 }.mapValues { Amounts.round(it.value) },
        date = date,
    )

    /** What every account of the tax authority is owed by [columns]. */
    fun accounts(columns: List<Declaration6Column>): List<PayrollAccountSum> {
        val accounts = pack.declarations.declaration6.associate { it.field to it.account }
        return columns
            .flatMap { it.amounts.entries }
            .groupBy { accounts[it.key] }
            .mapNotNull { (account, sums) -> account?.let { PayrollAccountSum(it.name, sums.sumOf { sum -> sum.value }) } }
            .sortedBy { PayrollAccount.valueOf(it.account) }
    }

    /** Sums from the numbers of the rows themselves, so rows of another program are added up the same way. */
    companion object {
        fun sums(rows: List<DeclarationRow>): Map<String, BigDecimal> =
            mapOf(
                D6.SOCIAL to rows.sumOf { product(it, D1.INSURABLE, D1.SOCIAL_INSURER, D1.SOCIAL_INSURED, D1.ACCIDENT) },
                D6.TEACHERS to rows.sumOf { product(it, D1.INSURABLE, D1.TEACHERS) },
                D6.UNIVERSAL to rows.sumOf { product(it, D1.INSURABLE, D1.UNIVERSAL_INSURER, D1.UNIVERSAL_INSURED) },
                D6.PROFESSIONAL to rows.sumOf { product(it, D1.INSURABLE, D1.PROFESSIONAL) },
                D6.HEALTH to
                    rows.sumOf {
                        product(it, D1.INSURABLE, D1.PAY_HEALTH_INSURER, D1.PAY_HEALTH_INSURED) +
                            product(it, D1.HEALTH_BASE, D1.HEALTH_PERCENT) + product(it, D1.UNPAID_BASE, D1.UNPAID_PERCENT)
                    },
            )

        private fun product(
            row: DeclarationRow,
            base: String,
            vararg percents: String,
        ): BigDecimal = percents.sumOf { Amounts.round(Amounts.percentOf(row.amountOrZero(base), row.amountOrZero(it))) }
    }
}
