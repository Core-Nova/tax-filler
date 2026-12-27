package bg.taxfiller.accounting.model.payroll

import bg.taxfiller.accounting.model.AccountingPermissions
import bg.taxfiller.accounting.model.RecordTypes
import bg.taxfiller.records.StateMachine
import bg.taxfiller.records.Tone
import bg.taxfiller.records.Transition
import java.math.BigDecimal
import java.time.LocalDate
import java.time.YearMonth
import java.util.UUID

/**
 * A person who works for a client employer. The identifier, the facts about capacity and pension and the notes are
 * sealed at rest ([SEALED]); a list never holds them. [birthGroup] is tax-engine's code (which pension fund applies).
 * No diagnosis, no address, no bank account: nothing the month is not computed from.
 */
data class PayrollPerson(
    val firstName: String,
    val middleName: String? = null,
    val lastName: String,
    val birthGroup: String,
    val identifierKind: String? = null,
    val identifier: String? = null,
    /** 50 percent or more reduced working capacity: a yes or no, never why. */
    val reducedCapacity: Boolean = false,
    val pensioner: Boolean = false,
    val pensionByChoice: Boolean = false,
    val notes: String? = null,
) {
    fun fullName(): String = listOfNotNull(firstName, middleName, lastName).joinToString(" ")

    /** Keeps the person out of any log line that prints the object. */
    override fun toString(): String = "PayrollPerson"

    companion object {
        val SEALED = setOf("identifier", "identifierKind", "reducedCapacity", "pensioner", "pensionByChoice", "notes")

        /** tax-engine's codes: born before 1 January 1960, or later. */
        val BIRTH_GROUPS = setOf("BEFORE_1960", "AFTER_1959")

        const val PERSONAL_NUMBER = "personal_number"

        /** The person's own number, the number of a foreigner, or one the tax authority issued. */
        val IDENTIFIER_KINDS = setOf(PERSONAL_NUMBER, "foreigner_number", "revenue_number")
    }
}

/**
 * What an employment contract says from a day on: the contract itself, or an agreement that changes it. Codes are those
 * of tax-engine's payroll layout; [accidentActivity] is the employer's own unless it is named here. [positionCode] is
 * the national classification of occupations, [personActivity] the four digits of field 12.2 of declaration 1.
 */
data class ContractTerms(
    val from: LocalDate,
    val agreementNumber: String? = null,
    val basicPay: BigDecimal,
    val statutoryDailyHours: BigDecimal = FULL_DAY,
    val agreedDailyHours: BigDecimal = FULL_DAY,
    val insuredKind: String,
    val category: Int = LEAST_CATEGORY,
    val floorRow: Int? = null,
    val professionGroup: Int? = null,
    val accidentActivity: String? = null,
    val positionCode: String? = null,
    val positionName: String? = null,
    val personActivity: String? = null,
    val disabilityEnterprise: Boolean = false,
    /** The day the recognised service is counted from; null: no supplement for seniority. */
    val seniorityFrom: LocalDate? = null,
    /** Percent for each year; the legal minimum when left out. */
    val seniorityPercent: BigDecimal? = null,
) {
    /** The terms a month is computed with, without the pay and what only a person reads. */
    fun computedTerms(): ContractTerms =
        copy(from = LocalDate.EPOCH, agreementNumber = null, basicPay = BigDecimal.ZERO, positionCode = null, positionName = null)

    companion object {
        val FULL_DAY = BigDecimal("8")
        const val LEAST_CATEGORY = 3
    }
}

/** An employment contract with every agreement that changed it, by day. [terms] starts on or before [startedOn]. */
data class EmploymentContract(
    val personId: UUID,
    val number: String,
    val signedOn: LocalDate? = null,
    val startedOn: LocalDate,
    val endedOn: LocalDate? = null,
    val main: Boolean = true,
    /** The dates in the employment register, when they were entered there. */
    val registerStartedOn: LocalDate? = null,
    val registerEndedOn: LocalDate? = null,
    val terms: List<ContractTerms>,
) {
    /** The days of [month] the contract is in force, or null when there is none. */
    fun daysIn(month: YearMonth): DayRange? = DayRange.of(startedOn, endedOn, month)

    /** What of the contract a month is computed from: two contracts that say the same of [month] change nothing in it. */
    fun about(month: YearMonth): Any? {
        val days = daysIn(month) ?: return null
        val register = listOf(registerStartedOn, registerEndedOn).map { day -> day?.takeIf { YearMonth.from(it) == month } }
        val said = termsIn(month).map { it.days to it.terms.copy(from = LocalDate.EPOCH, agreementNumber = null) }
        return listOf(days, main, register, said)
    }

    /** The terms of [month] and the days each of them holds, oldest first. */
    fun termsIn(month: YearMonth): List<TermsInMonth> {
        val days = daysIn(month) ?: return emptyList()
        val sorted = terms.sortedBy { it.from }
        return sorted.mapIndexedNotNull { i, terms ->
            val end = sorted.getOrNull(i + 1)?.from?.minusDays(1)
            val from = maxOf(days.from, terms.from)
            val to = minOf(days.to, end ?: days.to)
            if (from.isAfter(to)) null else TermsInMonth(DayRange(from, to), terms)
        }
    }
}

data class TermsInMonth(
    val days: DayRange,
    val terms: ContractTerms,
)

/** Days from one to another, both included. */
data class DayRange(
    val from: LocalDate,
    val to: LocalDate,
) {
    fun common(other: DayRange): DayRange? {
        val from = maxOf(from, other.from)
        val to = minOf(to, other.to)
        return if (from.isAfter(to)) null else DayRange(from, to)
    }

    fun days(): List<LocalDate> = generateSequence(from) { it.plusDays(1) }.takeWhile { !it.isAfter(to) }.toList()

    companion object {
        /** The days of [month] between [from] and [to] (null: still going on), or null when there are none. */
        fun of(
            from: LocalDate,
            to: LocalDate?,
            month: YearMonth,
        ): DayRange? {
            val all = DayRange(month.atDay(1), month.atEndOfMonth())
            return all.common(DayRange(from, to ?: all.to.coerceAtLeast(from)))
        }
    }
}

/**
 * Days an employee did not work. [kind] is a code of tax-engine's layout; sealed at rest because some kinds say that a
 * person was ill or had a child. There is no field for a diagnosis, a sick note's number or a reason, on purpose.
 */
data class PayrollAbsence(
    val contractId: UUID,
    val kind: String,
    val from: LocalDate,
    val to: LocalDate,
    val continuation: Boolean = false,
    val insuredElsewhere: Boolean = false,
    val dailyPay: BigDecimal? = null,
) {
    /** What of the absence a month is computed from. */
    fun about(month: YearMonth): Any? = DayRange.of(from, to, month)?.let { copy(from = it.from, to = it.to) }

    companion object {
        val SEALED = setOf("kind", "continuation", "insuredElsewhere", "dailyPay")
    }
}

/** One payment under a civil contract; the month it belongs to is the month it was paid in. */
data class CivilPayment(
    val personId: UUID,
    val kind: String,
    val contractNumber: String? = null,
    val contractDate: LocalDate? = null,
    val amount: BigDecimal,
    val paidOn: LocalDate,
    /** Days of work under the contract (declaration 1). */
    val days: Int? = null,
    val insuredElsewhere: Boolean = false,
    /** The person declared to the payer that they insure themselves: nothing is withheld. */
    val selfInsured: Boolean = false,
    val withholdInFourthQuarter: Boolean = false,
) {
    fun month(): YearMonth = YearMonth.from(paidOn)
}

/** What a payroll list may be narrowed to besides the filters every list has. */
data class PayrollFilter(
    val person: UUID? = null,
    val contract: UUID? = null,
    val month: YearMonth? = null,
)

/** A person: `active`, or `archived` once they are gone and nothing is entered for them any more. */
object PersonStatus {
    const val ACTIVE = "active"
    const val ARCHIVED = "archived"

    val MACHINE =
        StateMachine<Unit>(
            RecordTypes.PAYROLL_PERSON,
            mapOf(ACTIVE to Tone.SUCCESS, ARCHIVED to Tone.NEUTRAL),
            listOf(
                Transition("archive", setOf(ACTIVE), ARCHIVED, AccountingPermissions.PAYROLL_WRITE),
                Transition("restore", setOf(ARCHIVED), ACTIVE, AccountingPermissions.PAYROLL_WRITE),
            ),
        )
}

/** The one status of a contract, an absence or a payment: it is there. What changes them is an edit. */
object RecordedStatus {
    const val RECORDED = "recorded"

    fun machine(type: String): StateMachine<Unit> = StateMachine(type, mapOf(RECORDED to Tone.NEUTRAL), emptyList())
}
