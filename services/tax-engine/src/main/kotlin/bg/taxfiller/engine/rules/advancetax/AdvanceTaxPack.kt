package bg.taxfiller.engine.rules.advancetax

import bg.taxfiller.engine.model.AdvanceTaxStatus
import bg.taxfiller.engine.rules.NoteDef
import bg.taxfiller.engine.rules.PackYaml
import bg.taxfiller.engine.rules.RuleBook
import bg.taxfiller.engine.rules.RuleDef
import bg.taxfiller.jurisdiction.JurisdictionKey
import bg.taxfiller.jurisdiction.LocalText
import java.math.BigDecimal

/** A cell of the form that holds the tax of a group. */
data class AdvanceTaxCellDef(
    val key: String,
    val part: String,
    val row: String? = null,
    val column: String? = null,
    val name: LocalText,
    val verify: Boolean = true,
)

/** The incomes one article taxes together, in the order the contributions of the quarter reduce them. */
data class AdvanceTaxGroupDef(
    val key: String,
    val name: LocalText,
    val explanation: LocalText,
    val legalRef: String,
    val cell: AdvanceTaxCellDef,
)

/** A kind of income with its statutory expenses. */
data class AdvanceTaxKindDef(
    val code: String,
    val group: String,
    val name: LocalText,
    val expensePercent: BigDecimal,
    val legalRef: String,
)

/** The form itself: who files (part I) and the text that says no file is made. */
data class AdvanceTaxFormDef(
    val code: String,
    val name: LocalText,
    val legalRef: String,
    val filer: AdvanceTaxCellDef,
    val filerValue: String,
    val fileNote: LocalText,
    val filingNote: LocalText,
)

/** `advance-tax.yaml`. */
data class AdvanceTaxMain(
    val schemaVersion: Int,
    val taxYear: Int,
    val currency: String,
    val taxPercent: BigDecimal,
    val deadline: String,
    val form: AdvanceTaxFormDef,
    val groups: List<AdvanceTaxGroupDef>,
    val kinds: List<AdvanceTaxKindDef>,
    val lineExplanation: LocalText,
    val withheldExplanation: LocalText,
    val statuses: Map<AdvanceTaxStatus, LocalText>,
    val rules: List<RuleDef>,
    val verify: List<NoteDef>,
    val notChecked: List<NoteDef>,
)

/**
 * The quarterly advance tax of a person (TX23, `advance-tax.yaml`): kinds of income, groups by article and the cells of the form.
 * Optional per pack: without the file the endpoint answers 404 `advance_tax_not_defined`. Which quarters have advance tax and when it
 * is due is the deadline rule [AdvanceTaxMain.deadline], never written twice.
 */
class AdvanceTaxPack(
    val main: AdvanceTaxMain,
) {
    val book = RuleBook(main.rules, main.verify, main.notChecked)
    private val kinds = main.kinds.associateBy { it.code }

    fun kind(code: String): AdvanceTaxKindDef? = kinds[code]

    /** What is wrong with the file; empty when nothing is. */
    fun problems(taxYear: Int): List<String> {
        val groups = main.groups.map { it.key }
        return listOfNotNull("the file is for ${main.taxYear}, the pack for $taxYear".takeIf { main.taxYear != taxYear }) +
            book.problems(AdvanceTaxCalculator.RULES) +
            RuleBook.repeated("kind", main.kinds.map { it.code }) +
            RuleBook.repeated("group", groups) +
            main.kinds.filter { it.group !in groups }.map { "kind ${it.code} is in unknown group ${it.group}" } +
            main.kinds.filter { it.expensePercent !in PERCENTS }.map { "kind ${it.code} has a wrong percentage" } +
            (AdvanceTaxStatus.entries - main.statuses.keys).map { "no text for status $it" }
    }

    /** Every text with its path, for the language check of the pack (CY19). */
    fun texts(): List<Pair<String, LocalText>> =
        book.texts("advance-tax") +
            main.groups.flatMap {
                listOf(
                    "groups.${it.key}.name" to it.name,
                    "groups.${it.key}.explanation" to it.explanation,
                    "cells.${it.key}" to it.cell.name,
                )
            } +
            main.kinds.map { "kinds.${it.code}" to it.name } +
            main.statuses.map { "statuses.${it.key}" to it.value } +
            listOf(
                "form.name" to main.form.name,
                "form.filer" to main.form.filer.name,
                "form.fileNote" to main.form.fileNote,
                "form.filingNote" to main.form.filingNote,
                "lineExplanation" to main.lineExplanation,
                "withheldExplanation" to main.withheldExplanation,
            )

    /** Loading; [load] refuses a file that does not agree with itself. */
    companion object {
        const val FILE = "advance-tax.yaml"
        private val PERCENTS = BigDecimal.ZERO..BigDecimal(100)

        fun exists(key: JurisdictionKey): Boolean = PackYaml.exists(key, FILE)

        fun load(key: JurisdictionKey): AdvanceTaxPack =
            AdvanceTaxPack(PackYaml.load(key, FILE, AdvanceTaxMain::class.java)).also {
                val problems = it.problems(key.taxYear)
                require(problems.isEmpty()) { "$FILE of $key: ${problems.joinToString("; ")}" }
            }
    }
}
