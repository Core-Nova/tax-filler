package bg.taxfiller.engine.model

import com.fasterxml.jackson.databind.annotation.JsonDeserialize
import com.fasterxml.jackson.databind.annotation.JsonSerialize
import java.math.BigDecimal
import java.time.LocalDate

/** Which contribution rates a birth date gives: before 1 January 1960, or after 31 December 1959. The date itself is not asked. */
enum class PayrollBirthGroup { BEFORE_1960, AFTER_1959 }

/**
 * The contract a month is computed for (TX11). [insuredKind] is field 12 of declaration 1; [floorRow] and [professionGroup] pick the
 * minimum insurable income, [accidentActivity] (two digits) the accident fund rate. [main]: the main employment contract.
 */
data class PayrollContract(
    val insuredKind: String,
    val birthGroup: PayrollBirthGroup,
    val category: Int = THIRD_CATEGORY,
    val floorRow: Int? = null,
    val professionGroup: Int? = null,
    val accidentActivity: String? = null,
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val statutoryDailyHours: BigDecimal = FULL_DAY,
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val agreedDailyHours: BigDecimal = FULL_DAY,
    val startedOn: LocalDate? = null,
    val endedOn: LocalDate? = null,
    val main: Boolean = true,
    val disabilityEnterprise: Boolean = false,
) {
    /** The defaults: a full day and the third labour category. */
    companion object {
        const val THIRD_CATEGORY = 3
        private val FULL_DAY = BigDecimal("8.00")
    }
}

/** Service that counts for the seniority supplement; without [percentPerYear] the legal minimum is used. */
data class PayrollSeniority(
    val fullYears: Int,
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val percentPerYear: BigDecimal? = null,
)

/** One more amount of the month; [kind] is one of the pack's `payItems`. */
data class PayrollItem(
    val kind: String,
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val amount: BigDecimal,
)

/**
 * Working days of the month not worked, one entry for each leave or sick note. [dailyPay]: the average daily pay of a leave, or the
 * pay of a sick day when the employer pays more than the minimum. [continuation]: the sick note continues an earlier one.
 */
data class PayrollAbsence(
    val kind: String,
    val days: Int,
    val continuation: Boolean = false,
    val insuredElsewhere: Boolean = false,
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val dailyPay: BigDecimal? = null,
)

/** An amount kept from the net pay; [consent]: the worker agreed in writing. */
data class PayrollDeduction(
    val kind: String,
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val amount: BigDecimal,
    val consent: Boolean = false,
)

/** What the month is compared with; a part left out is not checked. */
data class PayrollComparison(
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val previousGross: BigDecimal? = null,
    val changeExplained: Boolean = false,
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val sheetNet: BigDecimal? = null,
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val garnishmentLimit: BigDecimal? = null,
    val leaveBalance: Int? = null,
    val unpaidDaysBefore: Int = 0,
)

/** One person, one contract, one month (`YYYY-MM`). No name or identifier: the calculation needs none. */
data class PayrollInput(
    val period: String,
    val contract: PayrollContract,
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val basicPay: BigDecimal,
    val seniority: PayrollSeniority? = null,
    val items: List<PayrollItem> = emptyList(),
    val absences: List<PayrollAbsence> = emptyList(),
    val deductions: List<PayrollDeduction> = emptyList(),
    val daysWorked: Int? = null,
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val earlierInsurable: BigDecimal = Amounts.NONE,
    val reducedCapacity: Boolean = false,
    val comparison: PayrollComparison = PayrollComparison(),
) {
    override fun toString(): String = "PayrollInput(period=$period)"
}

/**
 * One payment without an employment contract (TX11). [kind] is one of the pack's `civilKinds`. [insuredElsewhere]: insured on another
 * ground in the month, so any amount is insured. [pensionByChoice]: a pensioner who chose to be insured for a pension.
 * [reducedCapacity]: 50 percent or more reduced working capacity, which may mean that no advance tax is due yet.
 */
data class CivilContractInput(
    val period: String,
    val kind: String,
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val amount: BigDecimal,
    val birthGroup: PayrollBirthGroup,
    val insuredElsewhere: Boolean = false,
    val pensioner: Boolean = false,
    val pensionByChoice: Boolean = false,
    val selfInsured: Boolean = false,
    val withholdInFourthQuarter: Boolean = false,
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val earlierInsurable: BigDecimal = Amounts.NONE,
    val reducedCapacity: Boolean = false,
) {
    override fun toString(): String = "CivilContractInput(period=$period, kind=$kind)"
}
