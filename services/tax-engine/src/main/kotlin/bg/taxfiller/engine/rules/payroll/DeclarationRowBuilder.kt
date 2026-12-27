package bg.taxfiller.engine.rules.payroll

import bg.taxfiller.engine.model.Amounts
import bg.taxfiller.engine.model.PayrollContribution
import bg.taxfiller.engine.model.PayrollEmployer
import bg.taxfiller.engine.model.PayrollInput
import java.math.BigDecimal
import java.math.RoundingMode
import java.time.LocalDate
import java.time.YearMonth

/** Fills declaration 1 from a computed month (TX11). A field with nothing to say is left out. */
class DeclarationRowBuilder(
    private val pack: PayrollPack,
    private val employer: PayrollEmployer,
    private val month: YearMonth,
) {
    fun build(source: DeclarationEntry): DeclarationRow {
        val own = source.entry.row
        val fields = own ?: built(source)
        val order = pack.declarations.declaration1.map { it.key }
        val known = order.mapNotNull { key -> fields[key]?.takeIf(String::isNotEmpty)?.let { key to it } }
        return DeclarationRow(source, (known + fields.filterKeys { it !in order }.toList()).toMap())
    }

    private fun built(source: DeclarationEntry): Map<String, String> {
        val identity = identity(source)
        if (source.entry.correction == D1.DELETION) return identity
        val payroll = source.entry.payroll
        val body =
            if (payroll != null) {
                codes(source, payroll) + days(source, payroll) + hours(source, payroll) + pay(source)
            } else {
                civilDays(source)
            }
        return identity + body + contributions(source)
    }

    private fun identity(source: DeclarationEntry): Map<String, String> {
        val person = source.entry.person
        return filled(
            D1.CORRECTION to source.entry.correction,
            D1.MONTH to "%02d".format(month.monthValue),
            D1.YEAR to "${month.year}",
            D1.LIABLE to employer.identifier,
            D1.PERSON to person.identifier,
            D1.PERSON_CODE to person.identifierCode,
            D1.LAST_NAME to person.lastName,
            D1.INITIALS to person.initials,
            D1.KIND to source.insuredKind,
        )
    }

    private fun codes(
        source: DeclarationEntry,
        input: PayrollInput,
    ): Map<String, String> {
        val contract = input.contract
        val floor = pack.insuredKind(contract.insuredKind)?.floor == true
        val averaging = source.entry.averaging
        return filled(
            D1.PROFESSION to contract.professionGroup?.toString()?.takeIf { floor },
            D1.PERSON_ACTIVITY to source.entry.personActivity?.takeIf { floor },
            D1.FLOOR_ROW to contract.floorRow?.toString()?.takeIf { floor },
            D1.AVERAGING_MONTHS to averaging?.let { "%02d".format(it.months) },
            D1.AVERAGING_ORDER to averaging?.let { "%02d".format(it.order) },
            D1.FIRST_DAY to dayOf(contract.startedOn),
            D1.LAST_DAY to dayOf(contract.endedOn),
        )
    }

    private fun dayOf(date: LocalDate?): String? = date?.takeIf { YearMonth.from(it) == month }?.dayOfMonth?.toString()

    private fun days(
        source: DeclarationEntry,
        input: PayrollInput,
    ): Map<String, String> {
        val computed = requireNotNull(source.payroll)
        val absent = input.absences.groupBy { pack.absence(it.kind)?.field }.mapValues { (_, list) -> list.sumOf { it.days } }
        val counted = D1.DAY_PARTS.associateWith { (absent[it] ?: 0) + if (it == D1.WORKED_DAYS) computed.days.worked else 0 }
        val parts = if (computed.insurable.capLeft.signum() == 0) withoutContributions(counted) else counted
        val zeroHours = pack.insuredKind(input.contract.insuredKind)?.zeroHours == true
        return mapOf(
            D1.DAYS to "${parts.values.sum()}",
            D1.STATUTORY_HOURS to if (zeroHours) "0" else whole(input.contract.statutoryDailyHours),
            D1.AGREED_HOURS to if (zeroHours) "0" else whole(input.contract.agreedDailyHours),
        ) + parts.filterValues { it > 0 }.mapValues { "${it.value}" }
    }

    /** A person already at the cap on another ground: the days with pay count as service only, in field 16.4. */
    private fun withoutContributions(counted: Map<String, Int>): Map<String, Int> {
        val paid = listOf(D1.WORKED_DAYS, D1.EMPLOYER_SICK_DAYS)
        val moved = paid.sumOf { counted.getValue(it) }
        return counted + paid.associateWith { 0 } + (D1.SERVICE_DAYS to counted.getValue(D1.SERVICE_DAYS) + moved)
    }

    /** Half an hour rounds up. */
    private fun whole(hours: BigDecimal): String = hours.setScale(0, RoundingMode.HALF_UP).toPlainString()

    private fun hours(
        source: DeclarationEntry,
        input: PayrollInput,
    ): Map<String, String> {
        if (pack.insuredKind(input.contract.insuredKind)?.noWorkedHours == true) return emptyMap()
        val overtime = source.entry.overtimeHours ?: 0
        val leave = input.absences.filter { pack.absence(it.kind)?.field == D1.WORKED_DAYS }.sumOf { it.days }
        val days = requireNotNull(source.payroll).days.worked + leave
        val regular = whole(input.contract.agreedDailyHours.multiply(BigDecimal(days))).toInt()
        return filled(
            D1.HOURS to "${source.entry.hoursWorked ?: (regular + overtime)}",
            D1.OVERTIME to overtime.takeIf { it > 0 }?.toString(),
        )
    }

    private fun pay(source: DeclarationEntry): Map<String, String> {
        val computed = requireNotNull(source.payroll)
        val kind = pack.insuredKind(source.insuredKind)
        val totals = computed.totals
        val net = (totals.gross + totals.nonTaxable - totals.employeeContributions - totals.tax).max(Amounts.NONE)
        val taxed = kind?.taxed == true && computed.tax.taxable.signum() > 0
        return filled(
            D1.GROSS to money(totals.gross).takeIf { employer.guaranteeFund },
            D1.TAXABLE to money(computed.tax.taxable).takeIf { taxed },
            D1.TAX to money(computed.tax.amount).takeIf { taxed },
            D1.NET to money(net.min(computed.insurable.cap)).takeIf { kind?.net == true },
        )
    }

    private fun civilDays(source: DeclarationEntry): Map<String, String> {
        val days = source.entry.civilDays ?: 0
        return filled(
            D1.DAYS to "$days",
            D1.STATUTORY_HOURS to "0",
            D1.AGREED_HOURS to "0",
            D1.WORKED_DAYS to days.takeIf { it > 0 }?.toString(),
        )
    }

    private fun contributions(source: DeclarationEntry): Map<String, String> {
        val all = (source.payroll?.contributions ?: source.civil?.contributions.orEmpty()).associateBy { it.kind }
        val insurable = source.payroll?.insurable?.amount ?: source.civil?.insurable
        return filled(D1.INSURABLE to insurable?.takeIf { it.signum() > 0 }?.let(::money)) + payRates(all) + withoutPay(source, all)
    }

    private fun payRates(all: Map<String, PayrollContribution>): Map<String, String> {
        val social = all[ContributionKind.SOCIAL.name]
        val health = all[ContributionKind.HEALTH.name]
        val universal = all[ContributionKind.UNIVERSAL.name]
        return filled(
            D1.SOCIAL_INSURER to social?.employerPercent,
            D1.SOCIAL_INSURED to social?.employeePercent,
            D1.PAY_HEALTH_INSURER to health?.employerPercent,
            D1.PAY_HEALTH_INSURED to health?.employeePercent,
            D1.ACCIDENT to all[ContributionKind.ACCIDENT.name]?.employerPercent,
            D1.TEACHERS to all[ContributionKind.TEACHERS.name]?.employerPercent,
            D1.PROFESSIONAL to all[ContributionKind.PROFESSIONAL.name]?.employerPercent,
            D1.UNIVERSAL_INSURER to universal?.employerPercent,
            D1.UNIVERSAL_INSURED to universal?.employeePercent,
        )
    }

    /** Fields 17, 18, 27 and 28. Unpaid days owed by different payers share one field, so their bases are added. */
    private fun withoutPay(
        source: DeclarationEntry,
        all: Map<String, PayrollContribution>,
    ): Map<String, String> {
        val benefit = all[ContributionKind.HEALTH_BENEFIT.name]
        val unpaid =
            source.payroll
                ?.contributions
                .orEmpty()
                .filter { it.kind == ContributionKind.HEALTH_UNPAID.name }
        val percent = PayrollRates.percentText(pack.main.healthAbsence.unpaidPercent)
        return filled(
            D1.HEALTH_BASE to benefit?.base?.let(::money),
            D1.HEALTH_PERCENT to benefit?.employerPercent,
            D1.UNPAID_BASE to unpaid.takeIf { it.isNotEmpty() }?.sumOf { it.base }?.let(::money),
            D1.UNPAID_PERCENT to percent.takeIf { unpaid.isNotEmpty() },
        )
    }

    private fun money(amount: BigDecimal): String = Amounts.round(amount).toPlainString()

    private fun filled(vararg values: Pair<String, String?>): Map<String, String> =
        values.mapNotNull { (key, value) -> value?.let { key to it } }.toMap()
}
