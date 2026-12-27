package bg.taxfiller.engine.rules.payroll

import bg.taxfiller.engine.model.Amounts
import bg.taxfiller.engine.model.PayrollComputed
import bg.taxfiller.engine.model.PayrollFinding
import java.math.BigDecimal

/** The checks P01 to P12 of one person's month, and what the pack lacks for it (TX11). P13 needs the whole sheet: [DeclarationBuilder]. */
class PayrollChecks(
    private val month: PayrollMonth,
    private val pay: PayrollPay,
    private val computed: PayrollComputed,
) {
    private val pack = month.pack
    private val input = month.input
    private val contract = input.contract
    private val rules = pack.main.rules

    fun findings(): List<PayrollFinding> =
        (inputChecks() + absenceChecks() + resultChecks() + comparisonChecks())
            .filterValues { it }
            .keys
            .map { pack.finding(it) }

    /** What the tables must have, and the agreed pay. */
    private fun inputChecks(): Map<String, Boolean> {
        val kind = pack.insuredKind(contract.insuredKind)
        val supported = kind?.group != null
        val activity = contract.accidentActivity
        val leastPay = Amounts.round(month.period.minimumWage.multiply(month.hoursShare))
        return mapOf(
            "payroll.kind_not_supported" to !supported,
            "payroll.category" to (kind?.category != null && kind.category != contract.category),
            "payroll.floor_missing" to (computed.insurable.floorFullMonth == null),
            "payroll.accident_missing" to
                (kind?.group in pack.main.accidentGroups && (activity == null || pack.accidentPercent(month.month, activity) == null)),
            "payroll.reduced_capacity" to input.reducedCapacity,
            "P01" to (input.basicPay < leastPay),
            "P02" to !month.daysAgree,
            "P03" to seniorityTooLow(),
        )
    }

    private fun seniorityTooLow(): Boolean {
        val service = input.seniority ?: return false
        val percent = service.percentPerYear ?: return false
        return contract.main && service.fullYears >= 1 && percent < rules.seniorityPercentPerYear
    }

    private fun absenceChecks(): Map<String, Boolean> {
        val sick = month.absences.filter { it.def.pay == AbsencePay.EMPLOYER_SICK }.map { it.entry }
        val leave = month.absences.filter { it.def.pay == AbsencePay.LEAVE }.map { it.entry }
        val least = Amounts.round(pay.leastSickDay())
        val unpaid = month.absentDays { it.field == UNPAID_FIELD }
        val balance = input.comparison.leaveBalance
        return mapOf(
            "P05" to sick.any { it.days > if (it.continuation) 0 else rules.sickPayDays },
            "P06" to sick.any { entry -> entry.dailyPay?.let { it < least } == true },
            "P10" to (unpaid > 0 && input.comparison.unpaidDaysBefore + unpaid > rules.unpaidServiceDays),
            "P12" to (balance != null && leave.sumOf { it.days } > balance),
            "payroll.leave_base" to leave.any { it.days > 0 && it.dailyPay == null },
        )
    }

    private fun resultChecks(): Map<String, Boolean> {
        val insurable = computed.insurable
        val least = insurable.floor.min(insurable.capLeft)
        val sheetNet = input.comparison.sheetNet
        return mapOf(
            "P04" to (insurable.amount < least || insurable.amount > insurable.capLeft),
            "P07" to (sheetNet != null && sheetNet.compareTo(computed.totals.net) != 0),
            "P08" to (computed.totals.net.signum() < 0 || input.deductions.any { pack.deduction(it.kind)?.consent == true && !it.consent }),
        )
    }

    private fun comparisonChecks(): Map<String, Boolean> {
        val garnished = input.deductions.filter { pack.deduction(it.kind)?.garnishment == true }.sumOf { it.amount }
        val limit = input.comparison.garnishmentLimit
        return mapOf(
            "P09" to (garnished.signum() > 0 && (limit == null || garnished > limit)),
            "P11" to grossChanged(),
        )
    }

    private fun grossChanged(): Boolean {
        val previous = input.comparison.previousGross ?: return false
        if (input.comparison.changeExplained) return false
        val change = (computed.totals.gross - previous).abs()
        return change > Amounts.percentOf(previous, rules.grossChangePercent).max(BigDecimal.ZERO)
    }

    private companion object {
        /** Field of declaration 1 for unpaid leave that counts as service. */
        const val UNPAID_FIELD = "16.5"
    }
}
