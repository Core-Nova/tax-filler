package bg.taxfiller.accounting.service.payroll

import bg.taxfiller.accounting.model.Stored
import bg.taxfiller.accounting.model.payroll.AbsenceDays
import bg.taxfiller.accounting.model.payroll.CivilPayment
import bg.taxfiller.accounting.model.payroll.CivilRequest
import bg.taxfiller.accounting.model.payroll.ContractTerms
import bg.taxfiller.accounting.model.payroll.DayRange
import bg.taxfiller.accounting.model.payroll.DeclarationFacts
import bg.taxfiller.accounting.model.payroll.DeclaredPerson
import bg.taxfiller.accounting.model.payroll.EmploymentContract
import bg.taxfiller.accounting.model.payroll.PayComparison
import bg.taxfiller.accounting.model.payroll.PayPart
import bg.taxfiller.accounting.model.payroll.PayRequest
import bg.taxfiller.accounting.model.payroll.PayrollAbsence
import bg.taxfiller.accounting.model.payroll.PayrollPerson
import bg.taxfiller.accounting.model.payroll.RunInput
import bg.taxfiller.accounting.model.payroll.WorkCalendar
import java.math.BigDecimal
import java.math.RoundingMode
import java.time.LocalDate

/** A person's income of the month on one ground, and what the grounds before it left of the cap. */
data class GroundContext(
    val person: PayrollPerson,
    val earlierInsurable: BigDecimal,
    val hasContract: Boolean,
)

/**
 * Puts one contract or payment of [facts]' month in tax-engine's words, with the terms that are valid in the month. It
 * counts days by the pack's [calendar] and knows no rate, minimum or tax.
 */
class GroundRequests(
    private val facts: RunFacts,
    private val calendar: WorkCalendar,
) {
    private val month = facts.run.data.month

    fun input(contract: Stored<EmploymentContract>): RunInput = facts.inputs[contract.id] ?: RunInput()

    /** The absences of the contract in the month, in working days; one that takes only days off is left out. */
    fun absences(contract: Stored<EmploymentContract>): List<AbsenceDays> =
        away(contract)
            .map { (absence, days) ->
                AbsenceDays(absence.kind, days.size, absence.continuation, absence.insuredElsewhere, absence.dailyPay)
            }.filter { it.days > 0 }

    private fun away(contract: Stored<EmploymentContract>) =
        facts.absences[contract.id]
            .orEmpty()
            .sortedBy { it.from }
            .map { it to calendar.working(rangeOf(it, contract)) }

    private fun rangeOf(
        absence: PayrollAbsence,
        contract: Stored<EmploymentContract>,
    ): DayRange {
        val days = contract.data.daysIn(month) ?: DayRange(month.atDay(1), month.atEndOfMonth())
        return days.common(DayRange(absence.from, absence.to)) ?: NO_DAYS
    }

    /** The parts of the month one basic pay holds in, with the days worked in each. */
    fun parts(contract: Stored<EmploymentContract>): List<PayPart> {
        val absent = away(contract).flatMap { it.second }.toSet()
        val terms = contract.data.termsIn(month)
        val parts =
            terms.map {
                PayPart(
                    it.days.from,
                    it.days.to,
                    it.terms.basicPay,
                    calendar.working(it.days).count { day ->
                        day !in absent
                    },
                )
            }
        return parts.fold(emptyList()) { done, part ->
            val last = done.lastOrNull()
            if (last == null || last.basicPay.compareTo(part.basicPay) != 0) {
                done + part
            } else {
                done.dropLast(1) + last.copy(to = part.to, workedDays = last.workedDays + part.workedDays)
            }
        }
    }

    /**
     * tax-engine takes one basic pay for a month. When it changed inside the month this is the average by the days
     * worked under each, so that the pay for the days worked is what each part gives; the parts stay on the payslip.
     */
    private fun basicPay(parts: List<PayPart>): BigDecimal {
        val days = parts.sumOf { it.workedDays }
        if (parts.size == 1 || days == 0) return parts.last().basicPay
        return parts.sumOf { it.basicPay * BigDecimal(it.workedDays) }.divide(BigDecimal(days), CENTS, RoundingMode.HALF_UP)
    }

    fun pay(
        contract: Stored<EmploymentContract>,
        context: GroundContext,
    ): PayRequest {
        val terms = termsOf(contract)
        val input = input(contract)
        return PayRequest(
            month = month,
            birthGroup = context.person.birthGroup,
            terms =
                terms.copy(
                    basicPay = basicPay(parts(contract)),
                    accidentActivity = terms.accidentActivity ?: facts.employer?.accidentActivity(),
                ),
            startedOn = contract.data.startedOn,
            endedOn = contract.data.endedOn,
            main = contract.data.main,
            seniorityYears = PayrollRules.fullYears(terms.seniorityFrom, month),
            items = input.items,
            absences = absences(contract),
            deductions = input.deductions,
            daysWorked = input.daysWorked,
            earlierInsurable = context.earlierInsurable,
            reducedCapacity = context.person.reducedCapacity,
            comparison =
                PayComparison(
                    facts.previousGross[contract.id],
                    input.changeExplained,
                    input.garnishmentLimit,
                    input.leaveBalance,
                    input.unpaidDaysBefore,
                ),
        )
    }

    /** The last terms of the month: what a month is computed with does not change inside it, except the pay. */
    fun termsOf(contract: Stored<EmploymentContract>): ContractTerms =
        contract.data
            .termsIn(month)
            .last()
            .terms

    /** The facts only declaration 1 asks for. */
    fun declared(contract: Stored<EmploymentContract>): DeclarationFacts {
        val input = input(contract)
        return DeclarationFacts(
            personActivity = termsOf(contract).personActivity,
            averagingMonths = input.averagingMonths,
            averagingOrder = input.averagingOrder,
            hoursWorked = input.hoursWorked,
            overtimeHours = input.overtimeHours,
            registerStartedOn = contract.data.registerStartedOn,
            registerEndedOn = contract.data.registerEndedOn,
        )
    }

    fun civil(
        payment: Stored<CivilPayment>,
        context: GroundContext,
    ): CivilRequest =
        CivilRequest(
            month = month,
            kind = payment.data.kind,
            amount = payment.data.amount,
            birthGroup = context.person.birthGroup,
            insuredElsewhere = payment.data.insuredElsewhere || context.hasContract,
            pensioner = context.person.pensioner,
            pensionByChoice = context.person.pensionByChoice,
            selfInsured = payment.data.selfInsured,
            withholdInFourthQuarter = payment.data.withholdInFourthQuarter,
            earlierInsurable = context.earlierInsurable,
            reducedCapacity = context.person.reducedCapacity,
        )

    companion object {
        private const val CENTS = 2

        /** A range that holds no day. */
        private val NO_DAYS = DayRange(LocalDate.EPOCH.plusDays(1), LocalDate.EPOCH)

        /** The person as declaration 1 names them; the month is not computed while the identifier is missing. */
        fun declared(person: PayrollPerson): DeclaredPerson =
            DeclaredPerson(
                identifier = requireNotNull(person.identifier) { "the identifier is missing" },
                identifierKind = requireNotNull(person.identifierKind) { "the identifier kind is missing" },
                lastName = person.lastName,
                initials = listOfNotNull(person.firstName, person.middleName).joinToString("") { it.take(1).uppercase() },
            )
    }
}
