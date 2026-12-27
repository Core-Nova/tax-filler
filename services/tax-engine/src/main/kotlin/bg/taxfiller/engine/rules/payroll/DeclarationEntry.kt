package bg.taxfiller.engine.rules.payroll

import bg.taxfiller.engine.model.CivilContractComputed
import bg.taxfiller.engine.model.CivilInsurance
import bg.taxfiller.engine.model.PayrollBirthGroup
import bg.taxfiller.engine.model.PayrollComputed
import bg.taxfiller.engine.model.PayrollEntry
import java.math.BigDecimal
import java.time.YearMonth

/** The field numbers of declaration 1 the rules speak of; the pack holds their names and shapes. */
object D1 {
    const val CORRECTION = "1"
    const val MONTH = "2"
    const val YEAR = "3"
    const val LIABLE = "4"
    const val PERSON = "5"
    const val PERSON_CODE = "5.1"
    const val LAST_NAME = "6"
    const val INITIALS = "7"
    const val KIND = "12"
    const val PROFESSION = "12.1"
    const val PERSON_ACTIVITY = "12.2"
    const val FLOOR_ROW = "12.3"
    const val AVERAGING_MONTHS = "13-months"
    const val AVERAGING_ORDER = "13-order"
    const val FIRST_DAY = "14"
    const val LAST_DAY = "15"
    const val DAYS = "16-days"
    const val STATUTORY_HOURS = "16-statutory"
    const val AGREED_HOURS = "16-agreed"
    const val WORKED_DAYS = "16.1"
    const val BENEFIT_DAYS = "16.2"
    const val CHILD_DAYS = "16.3"
    const val SERVICE_DAYS = "16.4"
    const val UNPAID_DAYS = "16.5"
    const val EMPLOYER_SICK_DAYS = "16.A"
    const val HOURS = "16.7"
    const val OVERTIME = "16.8"
    const val HEALTH_BASE = "17"
    const val HEALTH_PERCENT = "18"
    const val INSURABLE = "21"
    const val SOCIAL_INSURER = "22-insurer"
    const val SOCIAL_INSURED = "22-insured"
    const val PAY_HEALTH_INSURER = "22.1-insurer"
    const val PAY_HEALTH_INSURED = "22.1-insured"
    const val ACCIDENT = "22.2"
    const val TEACHERS = "23"
    const val PROFESSIONAL = "25"
    const val UNIVERSAL_INSURER = "26-insurer"
    const val UNIVERSAL_INSURED = "26-insured"
    const val UNPAID_BASE = "27"
    const val UNPAID_PERCENT = "28"
    const val GROSS = "29"
    const val GUARANTEE = "30"
    const val TAXABLE = "31"
    const val TAX = "31a"
    const val NET = "34"

    /** The parts of the total of days. */
    val DAY_PARTS = listOf(WORKED_DAYS, BENEFIT_DAYS, CHILD_DAYS, SERVICE_DAYS, UNPAID_DAYS, EMPLOYER_SICK_DAYS)

    /** Kinds of insured with rules of their own on the form. */
    const val AVERAGED_KIND = "16"
    const val CIVIL_KIND = "14"
    const val HEALTH_ONLY_KIND = "28"
    const val TAX_ONLY_KIND = "90"
    const val DELETION = "З"
    const val CHANGE = "К"
}

/** An entry with its calculation: exactly one of [payroll] and [civil], as in the entry. */
class DeclarationEntry(
    val entry: PayrollEntry,
    val payroll: PayrollComputed?,
    val civil: CivilContractComputed?,
) {
    val insuredKind: String get() = entry.payroll?.contract?.insuredKind ?: D1.CIVIL_KIND

    /** The payer files no declaration 1 for a civil contract that is not insured. */
    val declared: Boolean get() = entry.row != null || civil == null || civil.insurance == CivilInsurance.INSURED

    /** The rates the person's facts give in [month]. */
    fun rates(
        rates: PayrollRates,
        month: YearMonth,
    ): Map<ContributionKind, PayrollRate> {
        val contract = entry.payroll?.contract
        val found =
            if (contract != null) {
                rates.of(month, contract)
            } else {
                val used =
                    civil
                        ?.contributions
                        .orEmpty()
                        .map { it.kind }
                        .toSet()
                rates.of(month, PayrollRateKey(PayrollGroup.CIVIL, birthGroup)).filter { it.kind.name in used }
            }
        return found.associateBy { it.kind }
    }

    val birthGroup: PayrollBirthGroup
        get() = entry.payroll?.contract?.birthGroup ?: requireNotNull(entry.civil).birthGroup
}

/** A row of declaration 1 as text by field, with its numbers read back; an unreadable number is null (its shape is a finding). */
class DeclarationRow(
    val source: DeclarationEntry,
    val fields: Map<String, String>,
) {
    val ref: String get() = source.entry.ref
    val kind: String? get() = fields[D1.KIND]
    val correction: String? get() = fields[D1.CORRECTION]

    /** A deletion holds only who and when, so the other checks do not apply. */
    val deletion: Boolean get() = correction == D1.DELETION

    fun amount(field: String): BigDecimal? = fields[field]?.toBigDecimalOrNull()

    fun amountOrZero(field: String): BigDecimal = amount(field) ?: BigDecimal.ZERO

    fun number(field: String): Int = fields[field]?.toIntOrNull() ?: 0

    fun filled(vararg names: String): Boolean = names.all { !fields[it].isNullOrEmpty() }

    fun empty(vararg names: String): Boolean = names.all { fields[it].isNullOrEmpty() }
}
