package bg.taxfiller.engine.rules.vat

import bg.taxfiller.engine.model.VatFinding
import bg.taxfiller.engine.model.VatLedgerName
import bg.taxfiller.engine.model.VatLedgerRow
import bg.taxfiller.engine.rules.PackYaml
import bg.taxfiller.jurisdiction.JurisdictionKey
import bg.taxfiller.jurisdiction.LocalText

/** Where a finding points: any of the parts may be missing. */
data class VatPlace(
    val ledger: VatLedgerName? = null,
    val row: VatLedgerRow? = null,
    val number: Int? = null,
    val column: String? = null,
    val cell: String? = null,
    val file: String? = null,
)

/**
 * The VAT rules of a jurisdiction and year (TX10): `vat.yaml` and its five companions `vat-ledgers`, `vat-return`, `vat-files`,
 * `vat-findings` and `vat-postings`. Optional per pack: without `vat.yaml` the VAT endpoints answer 404 `vat_not_defined`.
 * Every number, code, column, formula, record layout and text is data; the classes of this package only apply it.
 */
class VatPack(
    val main: VatMain,
    val ledgers: Map<VatLedgerName, VatLedgerDef>,
    val returnDef: VatReturnDef,
    val files: VatFilesDef,
    rules: VatRulesDef,
    val postings: VatPostingsDef,
) {
    val rules: List<VatRuleDef> = rules.rules
    private val rulesByCode = rules.rules.associateBy { it.code }
    private val types = main.documentTypes.associateBy { it.code }
    private val kinds = main.operationKinds.associateBy { it.code }
    private val cells = returnDef.cells.associateBy { it.cell }

    fun ledger(name: VatLedgerName): VatLedgerDef = ledgers.getValue(name)

    fun documentType(code: String): VatDocumentTypeDef? = types[code]

    fun operationKind(code: String): VatOperationKindDef? = kinds[code]

    fun cell(code: String): VatCellDef? = cells[code]

    fun cellOf(role: VatCellRole): VatCellDef = returnDef.cells.first { it.role == role }

    fun registration(code: String?): VatRegistrationKind =
        main.registrationKinds.firstOrNull { it.code == code } ?: main.registrationKinds.first()

    fun file(content: VatFileContent): VatFileDef = files.files.first { it.content == content }

    /** The finding of rule [code] at [place]; an unknown code is a programming error the pack check finds at start. */
    fun finding(
        code: String,
        place: VatPlace = VatPlace(),
    ): VatFinding {
        val rule = rulesByCode.getValue(code)
        return VatFinding(
            code = code,
            severity = rule.severity,
            ledger = place.ledger,
            row = place.row?.number ?: place.number,
            rowRef = place.row?.ref,
            column = place.column,
            cell = place.cell,
            file = place.file,
            text = rule.text,
            legalRef = rule.legalRef,
        )
    }

    /** Every text with its path, for the language check of the pack (CY19). */
    fun texts(): List<Pair<String, LocalText>> =
        main.rates.map { "vat.rates.${it.rate}" to it.name } +
            main.registrationKinds.map { "vat.registrationKinds.${it.code}" to it.name } +
            main.documentTypes.map { "vat.documentTypes.${it.code}" to it.name } +
            main.operationKinds.map { "vat.operationKinds.${it.code}" to it.name } +
            (main.expenseKinds + main.noVatReasons).map { "vat.codes.${it.code}" to it.name } +
            main.verify.map { "vat.verify.${it.key}" to it.text } +
            main.notChecked.map { "vat.notChecked.${it.key}" to it.text } +
            ledgers.flatMap { (name, l) -> l.columns.map { "vat-ledgers.$name.${it.column}" to it.name } } +
            returnDef.cells.flatMap {
                listOf(
                    "vat-return.${it.cell}.name" to it.name,
                    "vat-return.${it.cell}.explanation" to it.explanation,
                )
            } +
            rules.map { "vat-findings.${it.code}" to it.text } +
            postings.rules.map { "vat-postings.${it.key}" to it.reason } +
            postings.personReasons.map { (key, text) -> "vat-postings.personReasons.$key" to text }

    /** Loading; [load] checks the files against each other ([VatPackCheck]). */
    companion object {
        const val FILE = "vat.yaml"

        fun exists(key: JurisdictionKey): Boolean = PackYaml.exists(key, FILE)

        fun load(key: JurisdictionKey): VatPack {
            val ledgers = PackYaml.load(key, "vat-ledgers.yaml", VatLedgersDef::class.java)
            return VatPack(
                main = PackYaml.load(key, FILE, VatMain::class.java),
                ledgers = mapOf(VatLedgerName.SALES to ledgers.sales, VatLedgerName.PURCHASES to ledgers.purchases),
                returnDef = PackYaml.load(key, "vat-return.yaml", VatReturnDef::class.java),
                files = PackYaml.load(key, "vat-files.yaml", VatFilesDef::class.java),
                rules = PackYaml.load(key, "vat-findings.yaml", VatRulesDef::class.java),
                postings = PackYaml.load(key, "vat-postings.yaml", VatPostingsDef::class.java),
            ).also(VatPackCheck::require)
        }
    }
}
