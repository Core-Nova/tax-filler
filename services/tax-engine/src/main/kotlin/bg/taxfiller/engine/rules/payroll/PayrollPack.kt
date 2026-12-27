package bg.taxfiller.engine.rules.payroll

import bg.taxfiller.engine.model.PackNote
import bg.taxfiller.engine.model.PayrollFinding
import bg.taxfiller.engine.rules.PackYaml
import bg.taxfiller.jurisdiction.JurisdictionKey
import bg.taxfiller.jurisdiction.LocalText
import java.math.BigDecimal
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.YearMonth

/** Where a payroll finding points; any part may be missing. */
data class PayrollPlace(
    val ref: String? = null,
    val field: String? = null,
    val column: Int? = null,
)

/**
 * The payroll rules of a jurisdiction and year (TX11): `payroll.yaml` and its companions `payroll-tables`, `payroll-codes`,
 * `payroll-calendar`, `payroll-declarations` and `payroll-findings`. Optional per pack: without `payroll.yaml` the payroll
 * endpoints answer 404 `payroll_not_defined`. Every lookup is by month; what the tables lack is null, never guessed.
 */
class PayrollPack(
    val main: PayrollMain,
    val tables: PayrollTables,
    val codes: PayrollCodes,
    val calendar: PayrollCalendarDef,
    val declarations: PayrollDeclarationsDef,
    rules: PayrollRulesDef,
) {
    val rules: List<PayrollRuleDef> = rules.rules
    private val rulesByCode = rules.rules.associateBy { it.code }
    private val insuredKinds = codes.insuredKinds.associateBy { it.code }
    private val payItems = codes.payItems.associateBy { it.kind }
    private val absences = codes.absences.associateBy { it.kind }
    private val deductions = codes.deductions.associateBy { it.kind }
    private val civilKinds = codes.civilKinds.associateBy { it.code }
    private val lines = codes.lines.associateBy { it.kind }
    private val floors = tables.floors.associateBy { it.row }
    private val accidents = tables.accidentRates.associateBy { it.code }
    private val daysOff = calendar.daysOff.associateBy { it.date }

    fun period(month: YearMonth): PayrollPeriodDef = main.periods.first { "$month" >= it.from && "$month" <= it.to }

    fun insuredKind(code: String): InsuredKindDef? = insuredKinds[code]

    fun payItem(kind: String): PayItemDef? = payItems[kind]

    fun absence(kind: String): AbsenceDef? = absences[kind]

    fun deduction(kind: String): DeductionDef? = deductions[kind]

    fun civilKind(code: String): CivilKindDef? = civilKinds[code]

    fun line(kind: String): PayrollLineDef = lines.getValue(kind)

    fun floorRow(row: Int): FloorRowDef? = floors[row]

    /** The minimum insurable income of a full month in [row] and profession [group]; null when the table has none. */
    fun floor(
        month: YearMonth,
        row: Int,
        group: Int,
    ): BigDecimal? {
        val def = floors[row] ?: return null
        if (def.single != null) return at(def.single, month)
        return at(def.floors ?: tables.commonFloors, month)?.getOrNull(group - 1)
    }

    /** The accident fund rate of a two-digit activity; null when the table has none. */
    fun accidentPercent(
        month: YearMonth,
        activity: String,
    ): BigDecimal? = accidents[activity]?.let { at(it.rates, month) }

    private fun <T> at(
        values: Map<String, T>,
        month: YearMonth,
    ): T? =
        values.entries
            .filter { it.key <= "$month" }
            .maxByOrNull { it.key }
            ?.value

    fun isWorkingDay(date: LocalDate): Boolean =
        date.dayOfWeek != DayOfWeek.SATURDAY && date.dayOfWeek != DayOfWeek.SUNDAY && date !in daysOff

    /** Working days from [first] to [last], both included. */
    fun workingDays(
        first: LocalDate,
        last: LocalDate,
    ): Int = generateSequence(first) { it.plusDays(1) }.takeWhile { it <= last }.count(::isWorkingDay)

    fun workingDays(month: YearMonth): Int = workingDays(month.atDay(1), month.atEndOfMonth())

    fun daysOff(month: YearMonth): List<DayOffDef> = calendar.daysOff.filter { YearMonth.from(it.date) == month }

    /** The unconfirmed rules that [topics] used, and those that always hold. */
    fun verify(topics: Set<String>): List<PackNote> =
        main.verify.filter { it.topic == null || it.topic in topics }.map { PackNote(it.key, it.text) }

    val notChecked: List<PackNote> get() = main.notChecked.map { PackNote(it.key, it.text) }

    /** The finding of rule [code] at [place]; an unknown code is a programming error a test finds. */
    fun finding(
        code: String,
        place: PayrollPlace = PayrollPlace(),
    ): PayrollFinding {
        val rule = rulesByCode.getValue(code)
        return PayrollFinding(code, rule.severity, place.ref, place.field, place.column, rule.text, rule.legalRef)
    }

    /** Every text with its path, for the language check of the pack (CY19). */
    fun texts(): List<Pair<String, LocalText>> =
        (main.verify + main.notChecked).map { "payroll.notes.${it.key}" to it.text } +
            tables.professionGroups.map { "payroll-tables.professionGroups.${it.group}" to it.name } +
            tables.floors.map { "payroll-tables.floors.${it.row}" to it.name } +
            tables.accidentRates.map { "payroll-tables.accidentRates.${it.code}" to it.name } +
            codeTexts() +
            calendar.daysOff.map { "payroll-calendar.${it.date}" to it.name } +
            declarations.declaration1.map { "payroll-declarations.declaration1.${it.key}" to it.name } +
            declarations.declaration6.map { "payroll-declarations.declaration6.${it.field}" to it.name } +
            declarations.paymentKinds.map { "payroll-declarations.paymentKinds.${it.code}" to it.name } +
            listOf("payroll-declarations.fileNote" to declarations.fileNote) +
            rules.map { "payroll-findings.${it.code}" to it.text }

    private fun codeTexts(): List<Pair<String, LocalText>> =
        codes.insuredKinds.map { "payroll-codes.insuredKinds.${it.code}" to it.name } +
            codes.payItems.map { "payroll-codes.payItems.${it.kind}" to it.name } +
            codes.absences.map { "payroll-codes.absences.${it.kind}" to it.name } +
            codes.deductions.map { "payroll-codes.deductions.${it.kind}" to it.name } +
            codes.civilKinds.map { "payroll-codes.civilKinds.${it.code}" to it.name } +
            codes.lines.flatMap {
                listOf("payroll-codes.lines.${it.kind}.name" to it.name, "payroll-codes.lines.${it.kind}.explanation" to it.explanation)
            }

    /** Loading; [load] checks the files against each other ([PayrollPackCheck]). */
    companion object {
        const val FILE = "payroll.yaml"

        fun exists(key: JurisdictionKey): Boolean = PackYaml.exists(key, FILE)

        fun load(key: JurisdictionKey): PayrollPack =
            PayrollPack(
                main = PackYaml.load(key, FILE, PayrollMain::class.java),
                tables = PackYaml.load(key, "payroll-tables.yaml", PayrollTables::class.java),
                codes = PackYaml.load(key, "payroll-codes.yaml", PayrollCodes::class.java),
                calendar = PackYaml.load(key, "payroll-calendar.yaml", PayrollCalendarDef::class.java),
                declarations = PackYaml.load(key, "payroll-declarations.yaml", PayrollDeclarationsDef::class.java),
                rules = PackYaml.load(key, "payroll-findings.yaml", PayrollRulesDef::class.java),
            ).also { PayrollPackCheck.require(it, key.taxYear) }
    }
}
