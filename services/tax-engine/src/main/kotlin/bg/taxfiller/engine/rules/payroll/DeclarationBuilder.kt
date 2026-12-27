package bg.taxfiller.engine.rules.payroll

import bg.taxfiller.engine.model.PayrollDeclarationsComputed
import bg.taxfiller.engine.model.PayrollDeclarationsInput
import bg.taxfiller.engine.model.PayrollFinding
import bg.taxfiller.engine.model.PayrollTotals
import java.math.BigDecimal
import java.time.YearMonth
import bg.taxfiller.engine.model.Declaration1Row as Row

/** Declarations 1 and 6 of an employer's month as data, with every check (TX11). It makes no file for the tax authority. */
class DeclarationBuilder(
    private val pack: PayrollPack,
    private val identifiers: PayrollIdentifiers,
) {
    private val payroll = PayrollCalculator(pack)
    private val civil = CivilContractCalculator(pack)

    fun build(input: PayrollDeclarationsInput): PayrollDeclarationsComputed {
        val month = YearMonth.parse(input.period)
        val sources =
            input.entries.map { DeclarationEntry(it, it.payroll?.let(payroll::compute), it.civil?.let(civil::compute)) }
        val rowBuilder = DeclarationRowBuilder(pack, input.employer, month)
        val rows = sources.filter { it.declared }.map(rowBuilder::build)
        val checks = DeclarationRowChecks(pack, identifiers, month)
        val sums = Declaration6Builder(pack, input)
        val built = sums.build(rows)
        val columns = input.declaration6 ?: built
        val findings =
            payrollFindings(sources) + rows.flatMap(checks::findings) + contracts(input) + sheet(input, sources) +
                Declaration6Checks(pack, input, built, columns).findings()
        return PayrollDeclarationsComputed(
            declaration1 = rows.map { Row(it.ref, it.fields) },
            declaration6 = columns,
            accounts = sums.accounts(columns),
            findings = findings,
            topics = topics(sources, rows),
        )
    }

    private fun payrollFindings(sources: List<DeclarationEntry>): List<PayrollFinding> =
        sources.filter { it.entry.correction != D1.DELETION }.flatMap { source ->
            source.payroll
                ?.findings
                .orEmpty()
                .map { it.copy(ref = source.entry.ref) }
        }

    /** D1-18: every active contract has a row, and no row stands without a contract. */
    private fun contracts(input: PayrollDeclarationsInput): List<PayrollFinding> {
        val active = input.activeContracts?.toSet() ?: return emptyList()
        val declared = input.entries.filter { it.correction != D1.DELETION }.map { it.ref }
        return ((active - declared.toSet()) + (declared - active)).map { pack.finding("D1-18", PayrollPlace(ref = it)) }
    }

    /** P13: the totals row of the sheet is the sum over the people. */
    private fun sheet(
        input: PayrollDeclarationsInput,
        sources: List<DeclarationEntry>,
    ): List<PayrollFinding> {
        val sheet = input.sheet ?: return emptyList()
        val totals = sources.filter { it.entry.correction != D1.DELETION }.mapNotNull { it.payroll?.totals }
        val same =
            agree(sheet.gross, totals) { it.gross } &&
                agree(sheet.employeeContributions, totals) { it.employeeContributions } &&
                agree(sheet.tax, totals) { it.tax } &&
                agree(sheet.net, totals) { it.net } &&
                agree(sheet.employerContributions, totals) { it.employerContributions }
        return if (same) emptyList() else listOf(pack.finding("P13"))
    }

    private fun agree(
        printed: BigDecimal,
        totals: List<PayrollTotals>,
        column: (PayrollTotals) -> BigDecimal,
    ): Boolean = printed.compareTo(totals.sumOf(column)) == 0

    private fun topics(
        sources: List<DeclarationEntry>,
        rows: List<DeclarationRow>,
    ): Set<String> =
        sources.flatMap { it.payroll?.topics.orEmpty() }.toSet() +
            setOfNotNull("CORRECTION".takeIf { rows.any { it.correction != null } })
}
