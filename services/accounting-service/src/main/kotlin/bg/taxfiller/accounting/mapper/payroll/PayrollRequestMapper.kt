package bg.taxfiller.accounting.mapper.payroll

import bg.taxfiller.accounting.model.payroll.AbsenceDays
import bg.taxfiller.accounting.model.payroll.CivilRequest
import bg.taxfiller.accounting.model.payroll.DeclarationEntry
import bg.taxfiller.accounting.model.payroll.DeclarationFacts
import bg.taxfiller.accounting.model.payroll.DeclarationsRequest
import bg.taxfiller.accounting.model.payroll.DeclaredPerson
import bg.taxfiller.accounting.model.payroll.PayRequest
import bg.taxfiller.accounting.model.payroll.PayrollPerson
import bg.taxfiller.contracts.taxengine.CivilContractInput
import bg.taxfiller.contracts.taxengine.PayrollAveraging
import bg.taxfiller.contracts.taxengine.PayrollComparison
import bg.taxfiller.contracts.taxengine.PayrollContract
import bg.taxfiller.contracts.taxengine.PayrollDeclarationsInput
import bg.taxfiller.contracts.taxengine.PayrollDeduction
import bg.taxfiller.contracts.taxengine.PayrollEmployer
import bg.taxfiller.contracts.taxengine.PayrollEntry
import bg.taxfiller.contracts.taxengine.PayrollInput
import bg.taxfiller.contracts.taxengine.PayrollItem
import bg.taxfiller.contracts.taxengine.PayrollRegister
import bg.taxfiller.contracts.taxengine.PayrollSeniority
import bg.taxfiller.contracts.taxengine.PayrollTaxPaid
import java.math.BigDecimal
import bg.taxfiller.contracts.taxengine.PayrollAbsence as EngineAbsence
import bg.taxfiller.contracts.taxengine.PayrollPerson as EnginePerson

/** Payroll months as tax-engine's contract takes them; amounts as decimal strings. */
internal object PayrollRequestMapper {
    /** Field 5.1 of declaration 1: the person's own number, or one of a foreigner or issued by the tax authority. */
    private const val OWN_NUMBER = "0"
    private const val OTHER_NUMBER = "2"

    fun pay(request: PayRequest): PayrollInput =
        PayrollInput(
            period = request.month.toString(),
            contract = contract(request),
            basicPay = request.terms.basicPay.toPlainString(),
            seniority = request.seniorityYears?.let { PayrollSeniority(it, request.terms.seniorityPercent?.toPlainString()) },
            items = request.items.map { PayrollItem(it.kind, it.amount.toPlainString()) },
            absences = request.absences.map(::absence),
            deductions = request.deductions.map { PayrollDeduction(it.kind, it.amount.toPlainString(), it.consent) },
            daysWorked = request.daysWorked,
            earlierInsurable = request.earlierInsurable.toPlainString(),
            reducedCapacity = request.reducedCapacity,
            comparison =
                with(request.comparison) {
                    PayrollComparison(
                        previousGross = previousGross.plain(),
                        changeExplained = changeExplained,
                        garnishmentLimit = garnishmentLimit.plain(),
                        leaveBalance = leaveBalance,
                        unpaidDaysBefore = unpaidDaysBefore,
                    )
                },
        )

    private fun contract(request: PayRequest): PayrollContract =
        with(request.terms) {
            PayrollContract(
                insuredKind = insuredKind,
                birthGroup = request.birthGroup,
                category = category,
                floorRow = floorRow,
                professionGroup = professionGroup,
                accidentActivity = accidentActivity,
                statutoryDailyHours = statutoryDailyHours.toPlainString(),
                agreedDailyHours = agreedDailyHours.toPlainString(),
                startedOn = request.startedOn,
                endedOn = request.endedOn,
                main = request.main,
                disabilityEnterprise = disabilityEnterprise,
            )
        }

    private fun absence(absence: AbsenceDays): EngineAbsence =
        EngineAbsence(absence.kind, absence.days, absence.continuation, absence.insuredElsewhere, absence.dailyPay.plain())

    fun civil(request: CivilRequest): CivilContractInput =
        CivilContractInput(
            period = request.month.toString(),
            kind = request.kind,
            amount = request.amount.toPlainString(),
            birthGroup = request.birthGroup,
            insuredElsewhere = request.insuredElsewhere,
            pensioner = request.pensioner,
            pensionByChoice = request.pensionByChoice,
            selfInsured = request.selfInsured,
            withholdInFourthQuarter = request.withholdInFourthQuarter,
            earlierInsurable = request.earlierInsurable.toPlainString(),
            reducedCapacity = request.reducedCapacity,
        )

    fun declarations(request: DeclarationsRequest): PayrollDeclarationsInput =
        PayrollDeclarationsInput(
            period = request.month.toString(),
            employer = PayrollEmployer(request.employerId, request.guaranteeFund),
            entries = request.entries.map(::entry),
            activeContracts = request.activeContracts,
            paidIn = request.figures.paidIn?.toString(),
            notAccrued = request.figures.notAccrued,
            // left out when nothing was entered: tax-engine then counts the tax as withheld in the month and says so
            taxPaid =
                request.figures.taxPaid
                    .map {
                        PayrollTaxPaid(
                            it.month.toString(),
                            it.withheld.toPlainString(),
                            (it.advance ?: BigDecimal.ZERO).toPlainString(),
                        )
                    }.ifEmpty { null },
        )

    private fun entry(entry: DeclarationEntry): PayrollEntry =
        PayrollEntry(
            ref = entry.ref,
            person = person(entry.person),
            payroll = entry.pay?.let(::pay),
            civil = entry.civil?.let(::civil),
            correction = entry.correction,
            accepted = entry.accepted,
            personActivity = entry.facts.personActivity,
            averaging = averaging(entry.facts),
            hoursWorked = entry.facts.hoursWorked,
            overtimeHours = entry.facts.overtimeHours,
            civilDays = entry.facts.civilDays,
            register = register(entry.facts),
        )

    private fun person(person: DeclaredPerson): EnginePerson {
        val code = if (person.identifierKind == PayrollPerson.PERSONAL_NUMBER) OWN_NUMBER else OTHER_NUMBER
        return EnginePerson(person.identifier, code, person.lastName, person.initials)
    }

    private fun averaging(facts: DeclarationFacts): PayrollAveraging? {
        val months = facts.averagingMonths ?: return null
        return facts.averagingOrder?.let { PayrollAveraging(months, it) }
    }

    private fun register(facts: DeclarationFacts): PayrollRegister? =
        PayrollRegister(facts.registerStartedOn, facts.registerEndedOn).takeIf { it.startedOn != null || it.endedOn != null }

    private fun BigDecimal?.plain(): String? = this?.toPlainString()
}
