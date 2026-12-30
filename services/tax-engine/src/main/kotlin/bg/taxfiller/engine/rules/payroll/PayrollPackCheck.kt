package bg.taxfiller.engine.rules.payroll

import java.math.BigDecimal
import java.time.YearMonth

/** Checks the payroll files against each other when the service starts, so a mistake in a pack is found before a payslip. */
object PayrollPackCheck {
    fun require(
        pack: PayrollPack,
        taxYear: Int,
    ) {
        val problems = problems(pack, taxYear)
        require(problems.isEmpty()) { "payroll pack: ${problems.joinToString("; ")}" }
    }

    /** What is wrong with [pack]; empty when nothing is. */
    fun problems(
        pack: PayrollPack,
        taxYear: Int,
    ): List<String> = periods(pack, taxYear) + unique(pack) + tables(pack, taxYear) + codes(pack) + rules(pack) + rates(pack, taxYear)

    private fun months(taxYear: Int): List<YearMonth> = (1..MONTHS).map { YearMonth.of(taxYear, it) }

    private fun periods(
        pack: PayrollPack,
        taxYear: Int,
    ): List<String> =
        months(taxYear)
            .filter { m -> pack.main.periods.count { "$m" >= it.from && "$m" <= it.to } != 1 }
            .map { "$it is not in exactly one period" } +
            pack.calendar.daysOff
                .filter { it.date.year != taxYear }
                .map { "day off ${it.date} is in another year" }

    private fun unique(pack: PayrollPack): List<String> {
        val keys =
            mapOf(
                "insured kind" to pack.codes.insuredKinds.map { it.code },
                "pay item" to pack.codes.payItems.map { it.kind },
                "absence" to pack.codes.absences.map { it.kind },
                "deduction" to pack.codes.deductions.map { it.kind },
                "civil kind" to pack.codes.civilKinds.map { it.code },
                "line" to pack.codes.lines.map { it.kind },
                "floor row" to pack.tables.floors.map { "${it.row}" },
                "accident activity" to pack.tables.accidentRates.map { it.code },
                "day off" to pack.calendar.daysOff.map { "${it.date}" },
                "declaration 1 field" to pack.declarations.declaration1.map { it.key },
                "payment kind" to pack.declarations.paymentKinds.map { it.code },
                "rule" to pack.rules.map { it.code },
            )
        return keys.flatMap { (what, values) ->
            values.groupBy { it }.filterValues { it.size > 1 }.map { "$what ${it.key} is there twice" }
        }
    }

    private fun tables(
        pack: PayrollPack,
        taxYear: Int,
    ): List<String> {
        val first = YearMonth.of(taxYear, 1)
        val groups = pack.tables.professionGroups.size
        return pack.tables.floors
            .filter { pack.floor(first, it.row, 1) == null }
            .map { "floor row ${it.row} has no value in $first" } +
            pack.tables.accidentRates
                .filter { pack.accidentPercent(first, it.code) == null }
                .map { "activity ${it.code} has no rate in $first" } +
            pack.tables.commonFloors
                .filterValues { it.size != groups }
                .map { "common floors of ${it.key} are not $groups" }
    }

    private fun codes(pack: PayrollPack): List<String> {
        val lines = pack.codes.lines.map { it.kind }
        val needed = ContributionKind.entries.map { it.name } + PayrollLines.ALL
        val fields = pack.declarations.declaration1.map { it.key }
        val sums = pack.declarations.declaration6.map { it.field }
        return (needed - lines.toSet()).map { "no text for line $it" } +
            pack.codes.absences.mapNotNull { a ->
                a.field?.takeIf { it !in fields }?.let { "absence ${a.kind} counts in unknown field $it" }
            } +
            pack.declarations.paymentKinds.flatMap { k ->
                (k.fields - sums.toSet()).map { "payment kind ${k.code} fills unknown field $it" }
            } +
            PaymentRole.entries
                .filter { role -> pack.declarations.paymentKinds.count { it.role == role } != 1 }
                .map { "payment role $it is not there exactly once" }
    }

    private fun rules(pack: PayrollPack): List<String> = (RULES - pack.rules.map { it.code }.toSet()).map { "no text for rule $it" }

    private fun rates(
        pack: PayrollPack,
        taxYear: Int,
    ): List<String> =
        months(taxYear).flatMap { month ->
            PayrollGroup.entries
                .filter { group ->
                    pack.main.contributions.none {
                        it.group == group &&
                            it.kind == ContributionKind.HEALTH &&
                            it.inForce("$month")
                    }
                }.map { "group $it has no health rate in $month" }
        } +
            pack.main.contributions
                .filter { it.employer < BigDecimal.ZERO || it.employee < BigDecimal.ZERO }
                .map { "${it.fund} has a negative rate" }

    private const val MONTHS = 12

    /** Every rule the checks may report: the ids of the tax-law skill and our own. */
    private val RULES =
        (1..13).map { "P%02d".format(it) } + (1..20).map { "D1-%02d".format(it) } + (1..11).map { "D6-%02d".format(it) } +
            listOf(
                "payroll.kind_not_supported",
                "payroll.category",
                "payroll.floor_missing",
                "payroll.accident_missing",
                "payroll.reduced_capacity",
                "payroll.leave_base",
                "civil.reduced_capacity",
                "tax.assumed_paid_in_month",
            )
}
