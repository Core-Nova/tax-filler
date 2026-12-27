package bg.taxfiller.accounting.model.profile

import bg.taxfiller.accounting.model.AccountingPermissions
import bg.taxfiller.accounting.model.RecordTypes
import bg.taxfiller.records.StateMachine
import bg.taxfiller.records.Tone
import bg.taxfiller.records.Transition
import java.math.BigDecimal
import java.time.LocalDate
import java.time.YearMonth

/** A fact that holds from a day to a day (both included; [to] null while it still holds). */
interface Dated {
    val from: LocalDate
    val to: LocalDate?

    fun on(day: LocalDate): Boolean = !day.isBefore(from) && (to?.let { !day.isAfter(it) } ?: true)

    /** Whether it holds on at least one day of [month]. */
    fun during(month: YearMonth): Boolean = !from.isAfter(month.atEndOfMonth()) && (to?.let { !it.isBefore(month.atDay(1)) } ?: true)
}

/**
 * One VAT registration. [ground] is the rule pack's code of the ground (`vat/layout` `registrationKinds` of tax-engine);
 * the service keeps it and never reads a meaning into it. [address] is the one the VAT register holds (VIES needs it).
 */
data class VatRegistration(
    val vatNumber: String,
    val ground: String,
    override val from: LocalDate,
    override val to: LocalDate? = null,
    val address: String? = null,
) : Dated

/** How the entity accounts for VAT from a day on: period kind, cash accounting, Intrastat and OSS. */
data class VatSettings(
    override val from: LocalDate,
    override val to: LocalDate? = null,
    val periodKind: String = MONTHLY,
    val cashAccounting: Boolean = false,
    val intrastatArrivals: Boolean = false,
    val intrastatDispatches: Boolean = false,
    val oss: Boolean = false,
) : Dated {
    companion object {
        const val MONTHLY = "monthly"
        val PERIOD_KINDS = setOf(MONTHLY, "quarterly")
    }
}

/** The coefficient of partial credit a year uses, as the accountant determined it; [final] once the year is over. */
data class CreditCoefficient(
    val year: Int,
    val value: BigDecimal,
    val final: Boolean = false,
)

data class Branch(
    val number: Int,
    val name: String? = null,
    override val from: LocalDate,
    override val to: LocalDate? = null,
) : Dated

/** Who signs for the entity. Their personal number is never kept here: it is asked for when a file needs it. */
data class Representative(
    val name: String,
    val capacity: String,
    override val from: LocalDate,
    override val to: LocalDate? = null,
    val town: String? = null,
    val postCode: String? = null,
    val address: String? = null,
) : Dated {
    companion object {
        /** tax-engine's `VatDeclarant.capacity`. */
        val CAPACITIES = setOf("authorised", "representative")
    }
}

data class PayrollFacts(
    val hasEmployees: Boolean,
    val activityCode: String? = null,
    /** The guarantee fund covers the employer (field 29 of declaration 1). */
    val guaranteeFund: Boolean = false,
    override val from: LocalDate,
    override val to: LocalDate? = null,
) : Dated {
    /** The two digits of the main activity the accident fund's rate goes by: `62` of `62.01`. */
    fun accidentActivity(): String? = activityCode?.substringBefore('.')?.padStart(DIVISION, '0')?.take(DIVISION)

    private companion object {
        const val DIVISION = 2
    }
}

/** The facts of one financial year that size, audit and publication duties depend on (rules: tax-engine). */
data class CompanyYear(
    val year: Int,
    val netSales: BigDecimal? = null,
    val assets: BigDecimal? = null,
    val averageStaff: Int? = null,
)

/** The bookkeeping facts of one client entity, each list with its history by date. */
data class ProfileData(
    val vatRegistrations: List<VatRegistration> = emptyList(),
    val vatSettings: List<VatSettings> = emptyList(),
    val creditCoefficients: List<CreditCoefficient> = emptyList(),
    val branches: List<Branch> = emptyList(),
    val representatives: List<Representative> = emptyList(),
    val payroll: List<PayrollFacts> = emptyList(),
    val companyYears: List<CompanyYear> = emptyList(),
    val firstInactiveYear: Int? = null,
) {
    /** The registration of [month]: the latest one that holds on a day of it. */
    fun registrationIn(month: YearMonth): VatRegistration? = vatRegistrations.filter { it.during(month) }.maxByOrNull { it.from }

    fun settingsIn(month: YearMonth): VatSettings? = vatSettings.filter { it.during(month) }.maxByOrNull { it.from }

    fun representativeIn(month: YearMonth): Representative? = representatives.filter { it.during(month) }.maxByOrNull { it.from }

    fun payrollIn(month: YearMonth): PayrollFacts? = payroll.filter { it.during(month) }.maxByOrNull { it.from }

    /** The coefficient of [year]: the final one when both were entered. */
    fun coefficientOf(year: Int): BigDecimal? = creditCoefficients.filter { it.year == year }.maxByOrNull { it.final }?.value
}

/** What the profile says on one day. */
data class ProfileOnDay(
    val on: LocalDate,
    val vatRegistration: VatRegistration?,
    val vatSettings: VatSettings?,
    val creditCoefficient: BigDecimal?,
    val branches: List<Branch>,
    val representative: Representative?,
    val payroll: PayrollFacts?,
    val companyYear: CompanyYear?,
) {
    companion object {
        fun of(
            data: ProfileData,
            day: LocalDate,
        ) = ProfileOnDay(
            on = day,
            vatRegistration = data.vatRegistrations.firstOrNull { it.on(day) },
            vatSettings = data.vatSettings.firstOrNull { it.on(day) },
            creditCoefficient = data.coefficientOf(day.year),
            branches = data.branches.filter { it.on(day) },
            representative = data.representatives.firstOrNull { it.on(day) },
            payroll = data.payroll.firstOrNull { it.on(day) },
            companyYear = data.companyYears.firstOrNull { it.year == day.year },
        )
    }
}

/** Statuses of a profile: `active`, or `archived` once the firm no longer keeps the entity's books. */
object ProfileStatus {
    const val ACTIVE = "active"
    const val ARCHIVED = "archived"

    val MACHINE =
        StateMachine<Unit>(
            RecordTypes.PROFILE,
            mapOf(ACTIVE to Tone.SUCCESS, ARCHIVED to Tone.NEUTRAL),
            listOf(
                Transition("archive", setOf(ACTIVE), ARCHIVED, AccountingPermissions.WRITE),
                Transition("restore", setOf(ARCHIVED), ACTIVE, AccountingPermissions.WRITE),
            ),
        )
}
