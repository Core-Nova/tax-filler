package bg.taxfiller.engine.rules.payroll

import bg.taxfiller.engine.model.PayrollAbsence
import bg.taxfiller.engine.model.PayrollDays
import bg.taxfiller.engine.model.PayrollInput
import java.math.BigDecimal
import java.math.MathContext
import java.time.LocalDate
import java.time.YearMonth

/** An absence with its rules. */
data class DefinedAbsence(
    val def: AbsenceDef,
    val entry: PayrollAbsence,
)

/** A person's month with every lookup made (TX11): days, absences, amounts of the period. The input's codes are known to exist. */
class PayrollMonth(
    val pack: PayrollPack,
    val input: PayrollInput,
) {
    val month: YearMonth = YearMonth.parse(input.period)
    val period: PayrollPeriodDef = pack.period(month)
    val absences: List<DefinedAbsence> = input.absences.map { DefinedAbsence(requireNotNull(pack.absence(it.kind)), it) }

    private val firstDay: LocalDate = maxOf(input.contract.startedOn ?: month.atDay(1), month.atDay(1))
    private val lastDay: LocalDate = minOf(input.contract.endedOn ?: month.atEndOfMonth(), month.atEndOfMonth())
    private val contractDays = pack.workingDays(firstDay, lastDay)
    private val absentDays = input.absences.sumOf { it.days }

    val days: PayrollDays =
        (input.daysWorked ?: maxOf(contractDays - absentDays, 0)).let { worked ->
            PayrollDays(
                working = pack.workingDays(month),
                contract = contractDays,
                worked = worked,
                insured = worked + absences.filter { it.def.pay != null }.sumOf { it.entry.days },
            )
        }

    /** The days worked and the absences make the contract's days, no more and no less. */
    val daysAgree: Boolean = days.worked + absentDays == contractDays

    /** The part of a full working day that was agreed, at most 1. */
    val hoursShare: BigDecimal =
        input.contract.agreedDailyHours
            .divide(input.contract.statutoryDailyHours, MathContext.DECIMAL64)
            .min(BigDecimal.ONE)

    fun absentDays(predicate: (AbsenceDef) -> Boolean): Int = absences.filter { predicate(it.def) }.sumOf { it.entry.days }

    /** [amount] of a full month for [part] of its working days; not rounded. */
    fun forDays(
        amount: BigDecimal,
        part: Int,
    ): BigDecimal =
        if (part ==
            days.working
        ) {
            amount
        } else {
            amount.multiply(BigDecimal(part)).divide(BigDecimal(days.working), MathContext.DECIMAL64)
        }
}
