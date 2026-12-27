package bg.taxfiller.engine.rules.payroll

import bg.taxfiller.engine.model.Declaration6Column
import bg.taxfiller.engine.model.PayrollDeclarationsInput
import bg.taxfiller.engine.model.PayrollFinding
import java.math.BigDecimal
import java.time.LocalDate
import java.time.YearMonth

/**
 * The checks D6-01 to D6-11 (TX11): [columns] (built here, or of another program) against [expected], the ones the rows of declaration 1
 * give. A column is named by its place, counted from 1.
 */
class Declaration6Checks(
    private val pack: PayrollPack,
    private val input: PayrollDeclarationsInput,
    private val expected: List<Declaration6Column>,
    private val columns: List<Declaration6Column>,
) {
    private val kinds = pack.declarations.paymentKinds.associateBy { it.code }

    fun findings(): List<PayrollFinding> =
        equality() + taxes() + columns.flatMapIndexed { i, column -> column(column).map { (code, field) -> at(code, field, i + 1) } } +
            order() + orders()

    private fun at(
        code: String,
        field: String?,
        column: Int? = null,
    ) = pack.finding(code, PayrollPlace(field = field, column = column))

    private fun roles(vararg roles: PaymentRole): Set<String> =
        kinds.values
            .filter { it.role in roles }
            .map { it.code }
            .toSet()

    private fun sum(
        of: List<Declaration6Column>,
        codes: Set<String>,
        field: String,
        period: String? = null,
    ): BigDecimal =
        of
            .filter { it.paymentKind in codes && (period == null || it.period == period) }
            .sumOf { it.amounts[field] ?: BigDecimal.ZERO }

    /** Each contribution of the month equals the sum over declaration 1, and civil contracts keep to their own kind of payment. */
    private fun equality(): List<PayrollFinding> {
        val all = roles(PaymentRole.CIVIL, PaymentRole.PAY, PaymentRole.LATE_PAY)
        val civil = roles(PaymentRole.CIVIL)
        return CONTRIBUTIONS.mapNotNull { (field, code) ->
            val same = sum(columns, all, field, input.period).compareTo(sum(expected, all, field)) == 0
            val apart = sum(columns, civil, field, input.period).compareTo(sum(expected, civil, field)) == 0
            when {
                !same -> at(code, field)
                !apart -> at("D6-05", field)
                else -> null
            }
        }
    }

    private fun taxes(): List<PayrollFinding> {
        val codes = roles(PaymentRole.TAX)
        val months = (columns + expected).filter { it.paymentKind in codes }.map { it.period }.distinct()
        val wrong = months.filter { m -> sum(columns, codes, D6.TAX, m).compareTo(sum(expected, codes, D6.TAX, m)) != 0 }
        val assumed = input.taxPaid == null && expected.any { it.paymentKind in codes }
        return listOfNotNull(
            at("D6-06", D6.TAX).takeIf { wrong.isNotEmpty() },
            at("tax.assumed_paid_in_month", D6.TAX).takeIf { assumed },
        )
    }

    private fun column(column: Declaration6Column): List<Pair<String, String>> {
        val kind = kinds[column.paymentKind] ?: return listOf("D6-05" to D6.PAYMENT_KIND)
        val filled = column.amounts.filterValues { it.signum() != 0 }.keys
        val annual = kind.role == PaymentRole.ANNUAL_TAX
        val outside = (filled - kind.fields.toSet()).map { (if (annual) "D6-08" else "D6-05") to it }
        return outside +
            broken(
                ("D6-08" to D6.PERIOD) to (annual && YearMonth.parse(column.period).monthValue != LAST_MONTH),
                ("D6-07" to D6.DATE) to !dateFits(kind, column),
                ("D6-09" to D6.CORRECTION) to raises(column),
                ("D6-10" to D6.CORRECTION) to tooLate(kind, column),
            )
    }

    private fun dateFits(
        kind: PaymentKindDef,
        column: Declaration6Column,
    ): Boolean {
        val lastDay = column.date == YearMonth.from(column.date).atEndOfMonth()
        val period = YearMonth.parse(column.period)
        return when (kind.date) {
            PaymentDate.DAY -> true
            PaymentDate.LAST_DAY_OF_FIELD_9 -> column.date == period.atEndOfMonth()
            PaymentDate.LAST_DAY_OF_PAYMENT_MONTH ->
                lastDay || (kind.role == PaymentRole.PAY && column.date == period.plusMonths(1).atDay(D6.DUE_DAY))
        }
    }

    /** A correction lowers at least one sum and raises none; more money is a new declaration. */
    private fun raises(column: Declaration6Column): Boolean {
        val accepted = column.accepted ?: return false
        val changes =
            (accepted.keys + column.amounts.keys).map {
                (column.amounts[it] ?: BigDecimal.ZERO) -
                    (accepted[it] ?: BigDecimal.ZERO)
            }
        return column.correction != D1.CHANGE || changes.any { it.signum() > 0 } || changes.none { it.signum() < 0 }
    }

    /** Contributions: until the end of the second month after the one of filing; tax: until its filing day. */
    private fun tooLate(
        kind: PaymentKindDef,
        column: Declaration6Column,
    ): Boolean {
        val filed = input.filedOn ?: return false
        if (column.correction != D1.CHANGE) return false
        val filing = YearMonth.parse(column.period).plusMonths(1)
        val limit =
            when (kind.role) {
                PaymentRole.TAX -> workingDay(filing.atDay(D6.DUE_DAY))
                PaymentRole.ANNUAL_TAX -> workingDay(YearMonth.parse(column.period).plusMonths(2).atDay(D6.DUE_DAY))
                else -> filing.plusMonths(pack.declarations.contributionsCorrectionMonths.toLong()).atEndOfMonth()
            }
        return filed > limit
    }

    private fun workingDay(date: LocalDate): LocalDate = generateSequence(date) { it.plusDays(1) }.first(pack::isWorkingDay)

    private fun order(): List<PayrollFinding> {
        val sorted = columns.zipWithNext().all { (a, b) -> a.date <= b.date }
        return listOfNotNull(at("D6-07", D6.DATE).takeIf { !sorted })
    }

    private fun orders(): List<PayrollFinding> {
        val orders = input.paymentOrders ?: return emptyList()
        val owed = Declaration6Builder(pack, input).accounts(columns).associate { it.account to it.amount }
        val paid = orders.groupBy { it.account }.mapValues { (_, list) -> list.sumOf { it.amount } }
        val same = (owed.keys + paid.keys).all { (owed[it] ?: BigDecimal.ZERO).compareTo(paid[it] ?: BigDecimal.ZERO) == 0 }
        val named = orders.all { it.identifier == input.employer.identifier }
        return listOfNotNull(at("D6-11", null).takeIf { !same || !named })
    }

    private companion object {
        const val LAST_MONTH = 12
        val CONTRIBUTIONS =
            mapOf(
                D6.SOCIAL to "D6-01",
                D6.TEACHERS to "D6-02",
                D6.UNIVERSAL to "D6-03",
                D6.PROFESSIONAL to "D6-02",
                D6.HEALTH to "D6-04",
            )
    }
}
