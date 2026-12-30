package bg.taxfiller.engine.rules.payroll

import bg.taxfiller.engine.model.Amounts
import bg.taxfiller.engine.model.PayrollLine
import java.math.BigDecimal
import java.math.MathContext

/** The pay of a month (TX11): basic pay for the days worked, seniority, extra items, paid leave and the employer's sick days. */
class PayrollPay(
    private val month: PayrollMonth,
) {
    private val pack = month.pack
    private val input = month.input
    private val rules = pack.main.rules

    /** Percent of the basic pay for the whole service. */
    val seniorityPercent: BigDecimal =
        input.seniority?.let { (it.percentPerYear ?: rules.seniorityPercentPerYear).multiply(BigDecimal(it.fullYears)) } ?: BigDecimal.ZERO

    /** Agreed pay of a full month: basic pay and seniority. What a day of leave without an average, or of sickness, is worth at least. */
    private val agreedMonth = input.basicPay + Amounts.percentOf(input.basicPay, seniorityPercent)

    /** The agreed pay of one day, not rounded. */
    val agreedDay: BigDecimal =
        if (month.days.working == 0) BigDecimal.ZERO else agreedMonth.divide(BigDecimal(month.days.working), MathContext.DECIMAL64)

    /** Every line of pay; the sick pay of the employer depends on the lines for work and leave. */
    fun lines(): List<PayrollLine> {
        val work = listOfNotNull(basic(), seniority()) + items()
        val leave = paid(AbsencePay.LEAVE) { it.entry.dailyPay ?: agreedDay }
        val sickDay = sickDay(work, leave)
        return work + leave + paid(AbsencePay.EMPLOYER_SICK) { it.entry.dailyPay ?: sickDay }
    }

    /** Social expenses: insurable, but not counted when the minimum insurable income is reached. */
    fun outsideFloor(): BigDecimal =
        input.items
            .filter { pack.payItem(it.kind)?.run { insurable && outsideFloor } == true }
            .sumOf { it.amount }
            .setScale(Amounts.SCALE)

    /** The least a sick day may be paid: the percentage of the agreed day. */
    fun leastSickDay(): BigDecimal = Amounts.percentOf(agreedDay, rules.sickPayPercent)

    private fun basic(): PayrollLine {
        val def = pack.line(PayrollLines.BASIC)
        return PayrollLine(
            kind = def.kind,
            name = def.name,
            days = month.days.worked,
            base = input.basicPay,
            percent = null,
            amount = Amounts.round(month.forDays(input.basicPay, month.days.worked)),
            insurable = true,
            taxable = true,
            paid = true,
            explanation = def.explanation,
            legalRef = def.legalRef,
        )
    }

    private fun seniority(): PayrollLine? {
        if (seniorityPercent.signum() == 0) return null
        val def = pack.line(PayrollLines.SENIORITY)
        val base = basic().amount
        return PayrollLine(
            kind = def.kind,
            name = def.name,
            days = null,
            base = base,
            percent = PayrollRates.percentText(seniorityPercent),
            amount = Amounts.round(Amounts.percentOf(base, seniorityPercent)),
            insurable = true,
            taxable = true,
            paid = true,
            explanation = def.explanation,
            legalRef = def.legalRef,
        )
    }

    private fun items(): List<PayrollLine> =
        input.items.map { item ->
            val def = requireNotNull(pack.payItem(item.kind))
            PayrollLine(
                kind = def.kind,
                name = def.name,
                days = null,
                base = null,
                percent = null,
                amount = item.amount,
                insurable = def.insurable,
                taxable = def.taxable,
                paid = def.paid,
                explanation = null,
                legalRef = def.legalRef,
            )
        }

    /** The average daily gross of the month, at least the agreed day, times the percentage. */
    private fun sickDay(
        work: List<PayrollLine>,
        leave: List<PayrollLine>,
    ): BigDecimal {
        val paidDays = month.days.worked + leave.sumOf { it.days ?: 0 }
        val gross = (work + leave).filter { it.insurable && it.taxable && it.paid }.sumOf { it.amount }
        val average = if (paidDays == 0) agreedDay else gross.divide(BigDecimal(paidDays), MathContext.DECIMAL64)
        return Amounts.percentOf(average.max(agreedDay), rules.sickPayPercent)
    }

    private fun paid(
        pay: AbsencePay,
        day: (DefinedAbsence) -> BigDecimal,
    ): List<PayrollLine> =
        month.absences.filter { it.def.pay == pay && it.entry.days > 0 }.map { absence ->
            val value = day(absence)
            PayrollLine(
                kind = absence.def.kind,
                name = absence.def.name,
                days = absence.entry.days,
                base = Amounts.round(value),
                percent = null,
                amount = Amounts.round(value.multiply(BigDecimal(absence.entry.days))),
                insurable = true,
                taxable = pay == AbsencePay.LEAVE,
                paid = true,
                explanation = null,
                legalRef = absence.def.legalRef,
            )
        }
}
