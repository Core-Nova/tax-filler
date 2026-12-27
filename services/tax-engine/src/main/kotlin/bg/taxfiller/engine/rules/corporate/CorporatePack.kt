package bg.taxfiller.engine.rules.corporate

import bg.taxfiller.engine.model.CorporateInstalments
import bg.taxfiller.engine.rules.PackYaml
import bg.taxfiller.engine.rules.RuleBook
import bg.taxfiller.jurisdiction.JurisdictionKey
import bg.taxfiller.jurisdiction.LocalText

/** The parts of the company tax that stand in their own files. */
data class CorporateParts(
    val adjustments: CorporateAdjustmentsDef,
    val assets: CorporateAssetsDef,
    val advances: CorporateAdvancesDef,
    val expenseTax: CorporateExpenseTaxDef,
    val withholding: CorporateWithholdingDef,
    val sizes: CorporateSizesDef,
)

/**
 * The company tax rules of a jurisdiction and year (TX13): `corporate.yaml` and its companions `corporate-adjustments`, `-assets`,
 * `-advances`, `-expense-tax`, `-withholding`, `-size` and `-findings`. Optional per pack: without `corporate.yaml` the endpoints
 * answer 404 `corporate_not_defined`. Dates are rules of `deadlines.yaml`, named here and written there.
 */
class CorporatePack(
    val main: CorporateMain,
    val parts: CorporateParts,
    rules: CorporateRulesDef,
) {
    val book = RuleBook(rules.rules, main.verify, main.notChecked)
    private val entities = main.entityKinds.associateBy { it.kind }
    private val lines = main.lines.associateBy { it.key }
    private val adjustments = parts.adjustments.adjustments.associateBy { it.code }
    private val categories = parts.assets.categories.associateBy { it.category }
    private val donations = main.donations.kinds.associateBy { it.kind }
    private val social = parts.expenseTax.socialKinds.associateBy { it.kind }
    private val uses = parts.expenseTax.useKinds.associateBy { it.kind }
    private val payments = parts.withholding.payments.associateBy { it.kind }

    fun entity(kind: String): CorporateEntityDef? = entities[kind]

    fun line(key: String): CorporateLineDef = lines.getValue(key)

    fun adjustment(code: String): CorporateAdjustmentDef? = adjustments[code]

    fun category(category: String): CorporateAssetCategory? = categories[category]

    fun donation(kind: String): CorporateDonationDef? = donations[kind]

    fun social(kind: String): CorporateSocialDef? = social[kind]

    fun use(kind: String): CorporateUseDef? = uses[kind]

    fun payment(kind: String): CorporatePaymentDef? = payments[kind]

    fun instalment(kind: CorporateInstalments): CorporateInstalmentDef = parts.advances.instalments.first { it.kind == kind }

    /** The rules of `deadlines.yaml` these files name. */
    val deadlineRules: Set<String>
        get() =
            main.entityKinds.flatMap { it.deadlines }.toSet() + parts.advances.instalments.flatMap { it.deadlines } +
                parts.withholding.payments.flatMap { it.deadlines } +
                setOf(parts.advances.declaration, parts.advances.change, parts.expenseTax.deadline)

    /** Every text with its path, for the language check of the pack (CY19). */
    fun texts(): List<Pair<String, LocalText>> =
        book.texts("corporate") +
            main.entityKinds.map { "entityKinds.${it.kind}" to it.name } +
            main.donations.kinds.map { "donations.${it.kind}" to it.name } +
            main.lines.flatMap { listOf("lines.${it.key}.name" to it.name, "lines.${it.key}.explanation" to it.explanation) } +
            listOf("fileNote" to main.fileNote) +
            parts.adjustments.adjustments.flatMap {
                listOf("adjustments.${it.code}.name" to it.name, "adjustments.${it.code}.explanation" to it.explanation)
            } +
            parts.assets.categories.flatMap { c ->
                listOf("assets.${c.category}" to c.name) + c.options.map { "assets.${c.category}.${it.option}" to it.name }
            } +
            advanceTexts() + expenseTexts() + withholdingTexts() + sizeTexts()

    private fun advanceTexts(): List<Pair<String, LocalText>> =
        parts.advances.instalments.map { "advances.${it.kind}" to it.name } +
            listOf(
                "advances.newCompany" to parts.advances.newCompany,
                "advances.voluntary" to parts.advances.voluntary,
                "advances.interest" to parts.advances.interest.explanation,
            )

    private fun expenseTexts(): List<Pair<String, LocalText>> =
        listOf(
            "expenseTax.representative.name" to parts.expenseTax.representativeName,
            "expenseTax.representative.explanation" to parts.expenseTax.representativeExplanation,
        ) +
            parts.expenseTax.socialKinds.flatMap {
                listOf("expenseTax.${it.kind}.name" to it.name, "expenseTax.${it.kind}.explanation" to it.explanation)
            } +
            parts.expenseTax.useKinds.flatMap {
                listOf("expenseTax.${it.kind}.name" to it.name, "expenseTax.${it.kind}.explanation" to it.explanation)
            }

    private fun withholdingTexts(): List<Pair<String, LocalText>> =
        listOf("withholding.treaty" to parts.withholding.treatyExplanation) +
            parts.withholding.payments.flatMap {
                listOf("withholding.${it.kind}.name" to it.name, "withholding.${it.kind}.explanation" to it.explanation)
            }

    private fun sizeTexts(): List<Pair<String, LocalText>> {
        val sizes = parts.sizes
        return sizes.sizes.flatMap {
            listOf(
                "size.${it.category}.name" to it.name,
                "size.${it.category}.prepares" to it.prepares,
                "size.${it.category}.publishes" to it.publishes,
            )
        } +
            listOf(
                "size.simplified.prepares" to sizes.simplified.prepares,
                "size.simplified.publishes" to sizes.simplified.publishes,
                "size.audit.required" to sizes.audit.requiredText,
                "size.audit.notRequired" to sizes.audit.notRequiredText,
            )
    }

    /** Loading; [load] checks the files against each other ([CorporatePackCheck]). */
    companion object {
        const val FILE = "corporate.yaml"

        fun exists(key: JurisdictionKey): Boolean = PackYaml.exists(key, FILE)

        fun load(key: JurisdictionKey): CorporatePack =
            CorporatePack(
                main = PackYaml.load(key, FILE, CorporateMain::class.java),
                parts =
                    CorporateParts(
                        adjustments = PackYaml.load(key, "corporate-adjustments.yaml", CorporateAdjustmentsDef::class.java),
                        assets = PackYaml.load(key, "corporate-assets.yaml", CorporateAssetsDef::class.java),
                        advances = PackYaml.load(key, "corporate-advances.yaml", CorporateAdvancesDef::class.java),
                        expenseTax = PackYaml.load(key, "corporate-expense-tax.yaml", CorporateExpenseTaxDef::class.java),
                        withholding = PackYaml.load(key, "corporate-withholding.yaml", CorporateWithholdingDef::class.java),
                        sizes = PackYaml.load(key, "corporate-size.yaml", CorporateSizesDef::class.java),
                    ),
                rules = PackYaml.load(key, "corporate-findings.yaml", CorporateRulesDef::class.java),
            ).also { CorporatePackCheck.require(it, key.taxYear) }
    }
}
