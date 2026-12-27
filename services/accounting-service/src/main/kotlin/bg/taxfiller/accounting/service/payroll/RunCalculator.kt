package bg.taxfiller.accounting.service.payroll

import bg.taxfiller.accounting.model.EngineUnavailableException
import bg.taxfiller.accounting.model.Stored
import bg.taxfiller.accounting.model.payroll.AccountSum
import bg.taxfiller.accounting.model.payroll.CivilPayment
import bg.taxfiller.accounting.model.payroll.ComputedDeclarations
import bg.taxfiller.accounting.model.payroll.DeclarationEntry
import bg.taxfiller.accounting.model.payroll.DeclarationFacts
import bg.taxfiller.accounting.model.payroll.DeclarationsRequest
import bg.taxfiller.accounting.model.payroll.EmploymentContract
import bg.taxfiller.accounting.model.payroll.PayrollEngine
import bg.taxfiller.accounting.model.payroll.Payslip
import bg.taxfiller.accounting.model.payroll.RunResult
import bg.taxfiller.accounting.model.payroll.RunTotals
import java.math.BigDecimal
import java.util.UUID

/** One ground of the month computed: what the person gets, and what declaration 1 is made from. */
private data class Ground(
    val slip: Payslip,
    val entry: DeclarationEntry,
)

/**
 * Computes a payroll month with tax-engine, one contract or payment after the other: a person's grounds share one cap, so
 * each is told what the ones before it took. The order is the main contract, the others, then civil payments. It asks
 * outside any transaction and adds up; every rate, minimum and rounding is tax-engine's.
 */
class RunCalculator(
    private val engine: PayrollEngine,
    private val corrections: RunCorrections,
) {
    fun compute(
        facts: RunFacts,
        employerId: String,
    ): RunResult {
        val requests = GroundRequests(facts, engine.calendar(facts.run.data.month.year))
        val grounds = peopleOf(facts).flatMap { person(facts, requests, it) }
        val entries = grounds.map { it.entry }
        val request =
            DeclarationsRequest(
                month = facts.run.data.month,
                employerId = employerId,
                guaranteeFund = facts.employer?.guaranteeFund ?: false,
                entries = entries,
                activeContracts = entries.map { it.ref },
                figures = facts.run.data.figures,
            )
        val declarations = engine.declarations(request)
        val slips = grounds.map { it.slip }
        requireOnePack(slips, declarations)
        return RunResult(
            pack = declarations.pack,
            stamp = facts.stamp,
            slips = slips,
            entries = entries,
            declarations = declarations,
            correction = facts.filed?.let { corrections.of(it, request, declarations) },
            totals = totals(slips, declarations.accounts),
        )
    }

    /** In the order of the payroll sheet: by last and first name. */
    private fun peopleOf(facts: RunFacts): List<UUID> {
        val used = facts.contracts.map { it.data.personId } + facts.payments.map { it.data.personId }
        return used.distinct().sortedWith(compareBy({ facts.people[it]?.lastName }, { facts.people[it]?.firstName }, { it }))
    }

    private fun person(
        facts: RunFacts,
        requests: GroundRequests,
        id: UUID,
    ): List<Ground> {
        val contracts =
            facts.contracts
                .filter { it.data.personId == id }
                .sortedWith(compareBy({ !it.data.main }, { it.data.startedOn }, { it.id }))
        val payments = facts.payments.filter { it.data.personId == id }.sortedWith(compareBy({ it.data.paidOn }, { it.id }))
        val elsewhere = contracts.mapNotNull { requests.input(it).insurableElsewhere }.maxOrNull() ?: BigDecimal.ZERO
        val first = GroundContext(facts.people.getValue(id), elsewhere, contracts.isNotEmpty())
        val steps =
            contracts.map { c -> { at: GroundContext -> employment(requests, c, at) } } +
                payments.map { p -> { at: GroundContext -> civil(requests, p, at) } }
        return steps
            .fold(first to emptyList<Ground>()) { (at, done), step ->
                val ground = step(at)
                at.copy(earlierInsurable = at.earlierInsurable + ground.slip.insurable()) to done + ground
            }.second
    }

    private fun employment(
        requests: GroundRequests,
        contract: Stored<EmploymentContract>,
        at: GroundContext,
    ): Ground {
        val request = requests.pay(contract, at)
        val slip =
            Payslip(
                ref = contract.id,
                kind = Payslip.EMPLOYMENT,
                personId = contract.data.personId,
                personName = at.person.fullName(),
                contractNumber = contract.data.number,
                positionName = request.terms.positionName,
                parts = requests.parts(contract),
                absences = request.absences,
                pay = engine.compute(request),
                civil = null,
            )
        val entry =
            DeclarationEntry(
                ref = contract.id.toString(),
                person = GroundRequests.declared(at.person),
                pay = request,
                facts = requests.declared(contract),
            )
        return Ground(slip, entry)
    }

    private fun civil(
        requests: GroundRequests,
        payment: Stored<CivilPayment>,
        at: GroundContext,
    ): Ground {
        val request = requests.civil(payment, at)
        val slip =
            Payslip(
                ref = payment.id,
                kind = Payslip.CIVIL,
                personId = payment.data.personId,
                personName = at.person.fullName(),
                contractNumber = payment.data.contractNumber,
                positionName = null,
                parts = emptyList(),
                absences = emptyList(),
                pay = null,
                civil = engine.computeCivil(request),
            )
        val entry =
            DeclarationEntry(
                ref = payment.id.toString(),
                person = GroundRequests.declared(at.person),
                civil = request,
                facts = DeclarationFacts(civilDays = payment.data.days),
            )
        return Ground(slip, entry)
    }

    /** A pack released between two calls would mix two sets of rules in one month: a reason to try again. */
    private fun requireOnePack(
        slips: List<Payslip>,
        declarations: ComputedDeclarations,
    ) {
        val packs = slips.map { (it.pay?.pack ?: it.civil?.pack)?.packChecksum } + declarations.pack.packChecksum
        if (packs.distinct().size > 1) throw EngineUnavailableException()
    }

    private fun totals(
        slips: List<Payslip>,
        accounts: List<AccountSum>,
    ): RunTotals {
        val pays = slips.mapNotNull { it.pay?.totals }
        val civils = slips.mapNotNull { it.civil }
        return RunTotals(
            people = slips.map { it.personId }.distinct().size,
            gross = pays.sumOf { it.gross } + civils.sumOf { it.income },
            nonTaxable = pays.sumOf { it.nonTaxable },
            employeeContributions = pays.sumOf { it.employeeContributions } + civils.sumOf { it.employeeContributions },
            tax = pays.sumOf { it.tax } + civils.sumOf { it.tax.withheld },
            deductions = pays.sumOf { it.deductions },
            net = pays.sumOf { it.net } + civils.sumOf { it.paidOut },
            employerContributions = pays.sumOf { it.employerContributions } + civils.sumOf { it.payerContributions },
            employerCost = pays.sumOf { it.employerCost } + civils.sumOf { it.payerCost },
            accounts = accounts,
        )
    }
}
