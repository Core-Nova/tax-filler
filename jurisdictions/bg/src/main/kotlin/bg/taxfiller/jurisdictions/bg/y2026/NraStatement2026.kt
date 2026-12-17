package bg.taxfiller.jurisdictions.bg.y2026

import bg.taxfiller.jurisdictions.bg.model.IncomeCategory
import java.math.BigDecimal

/**
 * An income a payer's own document gives (employer certificate row, certificate column, payment slip, certificate for
 * чл. 35 income, or a typed entry naming its payer): the payer's EIK, the income codes it can stand for (one code, or a
 * group when the document names only a column or a rate) and the gross amount.
 */
data class DocumentedIncome(
    val eik: String,
    val codes: Set<String>,
    val gross: BigDecimal,
    val refs: List<String>,
)

/** One row of the NRA data (справка / prefilled return): one payer and one income code. */
data class NraRow(
    val fields: ItemFields,
    val eik: String,
    val code: String,
    val category: IncomeCategory,
    val gross: BigDecimal,
    val contributions: BigDecimal,
    val withheld: BigDecimal,
)

/**
 * The NRA statement (`nra_income_statement`), one item per row of the data the NRA shows in the prefilled return: payer
 * EIK, income code, amount (column 5 of the employer's report, or the gross paid), contributions, tax withheld, and for an
 * employer the main-employer box and the reliefs it applied. The payer's own document wins: a row whose payer EIK and
 * code a document already gives is not counted (WARNING `nra_row_duplicates_document` when the amounts agree within one
 * unit, `nra_row_amount_differs` with both items referenced when they do not; never summed). The other rows are the
 * fallback for payers without a certificate or slip. A second row of the same payer and code is counted once
 * (`nra_row_repeated`), as the NRA asks for its helper table.
 */
class NraStatement2026(
    private val run: Run2026,
    private val codes: IncomeCodes2026,
) {
    val rows: List<NraRow> by lazy { read() }

    fun has(category: IncomeCategory): Boolean = rows.any { it.category == category }

    /** The rows no payer document covers, in item order. */
    fun fallback(documented: List<DocumentedIncome>): List<NraRow> = rows.filter { !coveredBy(it, documented) }

    private fun coveredBy(
        row: NraRow,
        documented: List<DocumentedIncome>,
    ): Boolean {
        val matches = documented.filter { it.eik == row.eik && row.code in it.codes }
        if (matches.isEmpty()) return false
        val documentGross = matches.fold(BigDecimal.ZERO) { acc, d -> acc + d.gross }
        val refs = (listOf(row.fields.ref) + matches.flatMap { it.refs }).distinct().toTypedArray()
        val agrees = (documentGross - row.gross).abs() <= EmploymentCertificates2026.ONE_UNIT
        run.warning(if (agrees) "nra_row_duplicates_document" else "nra_row_amount_differs", *refs)
        return true
    }

    private fun read(): List<NraRow> {
        val seen = mutableMapOf<Pair<String, String>, NraRow>()
        val result = mutableListOf<NraRow>()
        run.itemsOf(TYPE).map { ItemFields(run, it) }.forEach { f ->
            val row = row(f) ?: return@forEach
            val first = seen[row.eik to row.code]
            if (first != null) {
                run.warning("nra_row_repeated", first.fields.ref, f.ref)
                return@forEach
            }
            seen[row.eik to row.code] = row
            result += row
        }
        return result
    }

    /** One row, or null with the gap recorded. An item typed before the rows existed (total only, no code) is not used. */
    private fun row(f: ItemFields): NraRow? {
        f.warnOtherYear()
        if (f.text("income_code") == null && f.text("total_income") != null) {
            run.warning("nra_row_incomplete", f.ref)
            return null
        }
        val eik = f.requireText("payer_eik")
        val code = f.requireText("income_code")
        if (!f.requireAmounts("amount") || eik == null || code == null) return null
        val category = categoryOf(code)
        if (category == null) {
            run.error("item_field_missing", f.ref)
            return null
        }
        return NraRow(
            fields = f,
            eik = eik,
            code = code,
            category = category,
            gross = f.amount("amount") ?: return null,
            contributions = f.amount("contributions") ?: BigDecimal.ZERO,
            withheld = f.amount("tax_withheld") ?: BigDecimal.ZERO,
        )
    }

    private fun categoryOf(code: String): IncomeCategory? =
        when {
            code in run.params.list("employment.codes") -> IncomeCategory.EMPLOYMENT
            codes.known(code) -> if (codes.of(code).rent) IncomeCategory.RENT else IncomeCategory.FREELANCE
            codes.isOther(code) -> IncomeCategory.OTHER
            else -> null
        }

    companion object {
        const val TYPE = "nra_income_statement"
    }
}
