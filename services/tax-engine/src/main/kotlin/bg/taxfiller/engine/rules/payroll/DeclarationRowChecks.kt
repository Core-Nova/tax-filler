package bg.taxfiller.engine.rules.payroll

import bg.taxfiller.engine.model.Amounts
import bg.taxfiller.engine.model.PayrollFinding
import java.math.BigDecimal
import java.time.LocalDate
import java.time.YearMonth

/** The country's own checks of identifiers, given by the caller of the rules. */
interface PayrollIdentifiers {
    /** [number] is a personal number of the home scheme (code 0 of field 5.1). */
    fun homePerson(number: String): Boolean

    /** [number] may name a liable person. */
    fun liable(number: String): Boolean
}

/** The checks D1-01 to D1-17, D1-19 and D1-20 of one row of declaration 1 (TX11). D1-18 needs every row: [DeclarationBuilder]. */
class DeclarationRowChecks(
    private val pack: PayrollPack,
    private val identifiers: PayrollIdentifiers,
    private val month: YearMonth,
) {
    private val amounts = DeclarationAmountChecks(pack, month)
    private val defs = pack.declarations.declaration1.associateBy { it.key }

    fun findings(row: DeclarationRow): List<PayrollFinding> {
        val always = shapes(row) + identity(row) + kind(row) + corrections(row)
        val rest = if (row.deletion) emptyList() else codes(row) + dates(row) + days(row) + hours(row) + amounts.broken(row)
        return (always + rest).distinct().map { (code, field) -> pack.finding(code, PayrollPlace(row.ref, field)) }
    }

    /** Required fields filled, nothing unknown, every value in its shape. */
    private fun shapes(row: DeclarationRow): List<Pair<String, String>> {
        val missing = defs.values.filter { it.required && row.empty(it.key) }.map { it.key }
        val wrong =
            row.fields
                .filter { (key, value) -> value.isNotEmpty() && defs[key]?.pattern?.matches(value) != true }
                .keys
        return (missing + wrong).map { "D1-01" to it }
    }

    private fun identity(row: DeclarationRow): List<Pair<String, String>> {
        val person = row.fields[D1.PERSON].orEmpty()
        val home = row.fields[D1.PERSON_CODE] == HOME_CODE
        return broken(
            ("D1-01" to D1.LIABLE) to !identifiers.liable(row.fields[D1.LIABLE].orEmpty()),
            ("D1-01" to D1.PERSON_CODE) to (home != identifiers.homePerson(person)),
            ("D1-01" to D1.MONTH) to (row.number(D1.MONTH) != month.monthValue),
            ("D1-01" to D1.YEAR) to (row.number(D1.YEAR) != month.year),
        )
    }

    private fun kind(row: DeclarationRow): List<Pair<String, String>> =
        broken(("D1-02" to D1.KIND) to (row.kind?.let(pack::insuredKind) == null))

    private fun codes(row: DeclarationRow): List<Pair<String, String>> {
        val needed = pack.insuredKind(row.kind.orEmpty())?.floor == true
        val fields = listOf(D1.PROFESSION, D1.PERSON_ACTIVITY, D1.FLOOR_ROW)
        val presence =
            when {
                row.kind == OPTIONAL_FLOOR_KIND -> emptyList()
                needed -> fields.filter { row.empty(it) }
                else -> fields.filter { row.filled(it) }
            }
        val floorRow = row.number(D1.FLOOR_ROW)
        val known = floorRow == pack.tables.noFloorRow || pack.floor(month, floorRow, row.number(D1.PROFESSION)) != null
        val averaged = row.kind == D1.AVERAGED_KIND
        val months = row.number(D1.AVERAGING_MONTHS)
        val inPeriod = months in 2..MAX_AVERAGING && row.number(D1.AVERAGING_ORDER) in 1..months
        return presence.map { "D1-03" to it } +
            broken(
                ("D1-03" to D1.FLOOR_ROW) to (row.filled(D1.FLOOR_ROW, D1.PROFESSION) && !known),
                ("D1-04" to D1.AVERAGING_MONTHS) to
                    if (averaged) !inPeriod else !row.empty(D1.AVERAGING_MONTHS, D1.AVERAGING_ORDER),
            )
    }

    private fun dates(row: DeclarationRow): List<Pair<String, String>> {
        val first = row.number(D1.FIRST_DAY)
        val last = row.number(D1.LAST_DAY)
        val contract =
            row.source.entry.payroll
                ?.contract
        val register = row.source.entry.register
        return broken(
            ("D1-05" to D1.FIRST_DAY) to (first > month.lengthOfMonth() || (row.filled(D1.FIRST_DAY, D1.LAST_DAY) && first > last)),
            ("D1-05" to D1.LAST_DAY) to (last > month.lengthOfMonth()),
            ("D1-20" to D1.FIRST_DAY) to (register != null && inMonth(register.startedOn) != inMonth(contract?.startedOn)),
            ("D1-20" to D1.LAST_DAY) to (register != null && inMonth(register.endedOn) != inMonth(contract?.endedOn)),
        )
    }

    private fun inMonth(date: LocalDate?): LocalDate? = date?.takeIf { YearMonth.from(it) == month }

    private fun days(row: DeclarationRow): List<Pair<String, String>> {
        if (row.kind == D1.TAX_ONLY_KIND) return broken(("D1-06" to D1.DAYS) to row.filled(D1.DAYS))
        val total = row.number(D1.DAYS)
        val statutory = row.number(D1.STATUTORY_HOURS)
        val agreed = row.number(D1.AGREED_HOURS)
        val zero = pack.insuredKind(row.kind.orEmpty())?.zeroHours == true
        return broken(
            ("D1-06" to D1.DAYS) to (total != D1.DAY_PARTS.sumOf(row::number) || total > pack.workingDays(month)),
            ("D1-07" to D1.AGREED_HOURS) to if (zero) statutory + agreed != 0 else agreed > statutory,
        )
    }

    private fun hours(row: DeclarationRow): List<Pair<String, String>> {
        val none = pack.insuredKind(row.kind.orEmpty())?.noWorkedHours == true
        val wrong = if (none) !row.empty(D1.HOURS, D1.OVERTIME) else row.number(D1.OVERTIME) > row.number(D1.HOURS)
        return broken(("D1-08" to D1.HOURS) to wrong)
    }

    /** A deletion holds only its few fields; neither it nor a correction changes who and when. Without `accepted` that is not checked. */
    private fun corrections(row: DeclarationRow): List<Pair<String, String>> {
        if (row.correction == null) return emptyList()
        val extra = if (row.deletion) row.fields.keys.filter { defs[it]?.deletion != true } else emptyList()
        val accepted = row.source.entry.accepted ?: return extra.map { "D1-19" to it }
        val changed = defs.values.filter { it.identity && it.key in accepted && accepted[it.key] != row.fields[it.key] }.map { it.key }
        return (extra + changed).map { "D1-19" to it }
    }

    private companion object {
        const val HOME_CODE = "0"
        const val MAX_AVERAGING = 12

        /** Under foreign law the minimum income applies only for some, so the three fields may be there or not. */
        const val OPTIONAL_FLOOR_KIND = "94"
    }
}

/** The places whose condition is broken. */
internal fun broken(vararg checks: Pair<Pair<String, String>, Boolean>): List<Pair<String, String>> =
    checks.filter { it.second }.map { it.first }

/** The checks of declaration 1 on amounts and rates: D1-09 to D1-17 (TX11). */
class DeclarationAmountChecks(
    private val pack: PayrollPack,
    private val month: YearMonth,
) {
    private val rates = PayrollRates(pack)

    fun broken(row: DeclarationRow): List<Pair<String, String>> = insurable(row) + withoutPay(row) + percents(row) + taxAndNet(row)

    private fun insurable(row: DeclarationRow): List<Pair<String, String>> {
        val period = pack.period(month)
        val limits =
            row.source.payroll
                ?.insurable
        val amount = row.amountOrZero(D1.INSURABLE)
        val days = row.number(D1.WORKED_DAYS) + row.number(D1.EMPLOYER_SICK_DAYS)
        val exempt = row.kind in setOf(D1.HEALTH_ONLY_KIND, D1.TAX_ONLY_KIND) || limits?.capLeft?.signum() == 0
        val least = if (pack.insuredKind(row.kind.orEmpty())?.floor == true) limits?.run { floor.min(capLeft) } else null
        return broken(
            ("D1-09" to D1.INSURABLE) to (!exempt && (days > 0) != (amount.signum() > 0)),
            ("D1-10" to D1.INSURABLE) to
                ((amount > period.cap && row.kind != D1.AVERAGED_KIND) || (least != null && days > 0 && amount < least)),
        )
    }

    /** Which of fields 17, 18, 27 and 28 the absences of the person ask for. */
    private fun withoutPay(row: DeclarationRow): List<Pair<String, String>> {
        val absences =
            row.source.entry.payroll
                ?.absences
                .orEmpty()
                .filter { it.days > 0 && !it.insuredElsewhere }
                .mapNotNull { pack.absence(it.kind) }
        val benefit = absences.any { it.health == AbsenceHealth.BENEFIT }
        val unpaid = absences.filter { it.health == AbsenceHealth.UNPAID_EMPLOYEE || it.health == AbsenceHealth.UNPAID_EMPLOYER }
        val noUnpaid = !row.filled(D1.UNPAID_BASE, D1.UNPAID_PERCENT)
        return broken(
            ("D1-11" to D1.HEALTH_BASE) to (benefit && !row.filled(D1.HEALTH_BASE, D1.HEALTH_PERCENT)),
            ("D1-11" to D1.UNPAID_BASE) to (unpaid.any { it.field == D1.CHILD_DAYS } && noUnpaid),
            ("D1-12" to D1.UNPAID_BASE) to (unpaid.any { it.field == D1.UNPAID_DAYS } && noUnpaid),
        )
    }

    private fun percents(row: DeclarationRow): List<Pair<String, String>> {
        val expected = if (row.amountOrZero(D1.INSURABLE).signum() > 0) row.source.rates(rates, month) else emptyMap()
        val fields = percentFields(expected)
        val wrong =
            fields.mapNotNull { (field, percent) ->
                val there = row.amount(field)
                when {
                    percent == null && there == null -> null
                    percent == null || there == null -> (if (field in BY_PERSON) "D1-14" else "D1-13") to field
                    percent.compareTo(there) != 0 -> "D1-13" to field
                    else -> null
                }
            }
        return wrong + broken(("D1-15" to D1.GUARANTEE) to row.filled(D1.GUARANTEE))
    }

    private fun percentFields(expected: Map<ContributionKind, PayrollRate>): Map<String, BigDecimal?> =
        mapOf(
            D1.SOCIAL_INSURER to expected[ContributionKind.SOCIAL]?.employer,
            D1.SOCIAL_INSURED to expected[ContributionKind.SOCIAL]?.employee,
            D1.PAY_HEALTH_INSURER to expected[ContributionKind.HEALTH]?.employer,
            D1.PAY_HEALTH_INSURED to expected[ContributionKind.HEALTH]?.employee,
            D1.ACCIDENT to expected[ContributionKind.ACCIDENT]?.employer,
            D1.TEACHERS to expected[ContributionKind.TEACHERS]?.employer,
            D1.PROFESSIONAL to expected[ContributionKind.PROFESSIONAL]?.employer,
            D1.UNIVERSAL_INSURER to expected[ContributionKind.UNIVERSAL]?.employer,
            D1.UNIVERSAL_INSURED to expected[ContributionKind.UNIVERSAL]?.employee,
        )

    /** The tax of the row follows from the row's own numbers; reliefs and the payer of unpaid leave come from the person's facts. */
    private fun taxAndNet(row: DeclarationRow): List<Pair<String, String>> {
        val computed = row.source.payroll ?: return emptyList()
        val net = row.amount(D1.NET)
        val taxed = pack.insuredKind(row.kind.orEmpty())?.taxed == true
        val base = (row.amountOrZero(D1.TAXABLE) - ownContributions(row) - computed.tax.relief).max(BigDecimal.ZERO)
        val tax = Amounts.round(Amounts.percentOf(base, pack.main.rules.taxPercent))
        val expectedNet = computed.totals.run { gross + nonTaxable - employeeContributions - this.tax }
        return broken(
            ("D1-16" to D1.TAX) to
                if (row.filled(D1.TAXABLE)) !taxed || row.amount(D1.TAX)?.compareTo(tax) != 0 else row.filled(D1.TAX),
            ("D1-17" to D1.NET) to
                (
                    net != null &&
                        (net > computed.insurable.cap || net.compareTo(expectedNet.max(BigDecimal.ZERO).min(computed.insurable.cap)) != 0)
                ),
        )
    }

    private fun ownContributions(row: DeclarationRow): BigDecimal {
        val insurable = row.amountOrZero(D1.INSURABLE)
        val onPay =
            listOf(D1.SOCIAL_INSURED, D1.PAY_HEALTH_INSURED, D1.UNIVERSAL_INSURED)
                .sumOf { Amounts.round(Amounts.percentOf(insurable, row.amountOrZero(it))) }
        val unpaid =
            row.source.payroll
                ?.contributions
                .orEmpty()
                .filter { it.kind == ContributionKind.HEALTH_UNPAID.name }
                .sumOf { it.employee }
        return onPay + unpaid
    }

    private companion object {
        /** Rates only some people have: there when they should not be, or missing, is D1-14. */
        val BY_PERSON = setOf(D1.TEACHERS, D1.PROFESSIONAL, D1.UNIVERSAL_INSURER, D1.UNIVERSAL_INSURED)
    }
}
