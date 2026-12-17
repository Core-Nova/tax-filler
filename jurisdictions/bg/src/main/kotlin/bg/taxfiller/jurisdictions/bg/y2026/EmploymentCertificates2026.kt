package bg.taxfiller.jurisdictions.bg.y2026

import bg.taxfiller.jurisdiction.CaseDocumentItem
import bg.taxfiller.jurisdictions.bg.Money
import java.math.BigDecimal

/**
 * One income row of an employer certificate (служебна бележка по чл. 45, ал. 1, образец № 1): column 5 (облагаем
 * доход, before contributions) and columns 6 to 8 (the person's compulsory contributions) of one code and one employer.
 * [basePercent] is the share of column 5 less contributions that is the annual base (code 103, row 5 of the
 * certificate); null means all of it (codes 101 and 102).
 */
data class EmploymentRow(
    val refs: List<String>,
    val gross: BigDecimal,
    val contributions: BigDecimal,
    val withheld: BigDecimal,
    val basePercent: BigDecimal?,
    /** The employer of the row (column 3, or the issuer's EIK for its own row) and its income code (column 2). */
    val eik: String? = null,
    val code: String? = null,
)

/** Relief the employers already applied, of one relief type (certificate rows 7 to 14), with the certificates it came from. */
data class EmployerRelief(
    val amount: BigDecimal,
    val refs: List<String>,
)

data class EmploymentResult(
    val rows: List<EmploymentRow>,
    /** By relief rule key ([ReliefRules2026]). */
    val reliefs: Map<String, EmployerRelief>,
)

/** A row for another employer that a main employer's certificate lists (that employer's income in the reconciliation). */
private data class OtherRow(
    val listedBy: ItemFields,
    val eik: String,
    val code: String,
    val gross: BigDecimal,
    val contributions: BigDecimal,
)

/**
 * Reads the employer certificates of a case. The certificate is the source of truth: column 5 is before contributions,
 * the base is column 5 less columns 6 to 8 (code 103: 10% of that), the tax withheld is the last row (row 20), and the
 * relief rows 7 to 14 are the reliefs the employer applied, by type. An employer whose income a main employer's
 * certificate already lists (same EIK) is counted once, from the main employer's rows.
 */
class EmploymentCertificates2026(
    private val run: Run2026,
) {
    private val rows = mutableListOf<EmploymentRow>()
    private val reliefs = linkedMapOf<String, EmployerRelief>()

    fun build(items: List<CaseDocumentItem>): EmploymentResult {
        val fields = items.map { ItemFields(run, it) }
        val others = fields.flatMap { otherRows(it) }
        val skipped = duplicates(fields, others)
        fields.filter { it.ref !in skipped }.forEach { certificate(it) }
        others.filter { it.listedBy.ref !in skipped }.forEach { otherRow(it) }
        return EmploymentResult(rows.toList(), reliefs.toMap())
    }

    private fun certificate(f: ItemFields) {
        f.warnOtherYear()
        if (!f.requireAmounts("taxable_income")) return
        val gross = f.amount("taxable_income") ?: return
        val withheld = taxWithheld(f) ?: return
        val code = codeOf(f, "income_code") ?: return
        val contributions = f.amount("contributions_withheld") ?: BigDecimal.ZERO
        rows += EmploymentRow(listOf(f.ref), gross, contributions, withheld, basePercent(code), f.text("employer_eik"), code)
        noteReliefs(reliefs, f)
    }

    private fun otherRow(o: OtherRow) {
        // the tax of this row is in the main employer's row 20 (column 9 of every row + row 18 - row 19)
        rows += EmploymentRow(listOf(o.listedBy.ref), o.gross, o.contributions, BigDecimal.ZERO, basePercent(o.code), o.eik, o.code)
    }

    /**
     * Row 20 (`tax_total`); for an item confirmed before that field, the deprecated `tax_withheld`; on a certificate
     * from an employer that is not the main one, column 9 alone (row 20 equals it there). Null, with the gap recorded,
     * when none is there.
     */
    private fun taxWithheld(f: ItemFields): BigDecimal? {
        f.amount("tax_total")?.let { return it }
        f.amount("tax_withheld")?.let { return it }
        if (!isMainEmployer(f)) f.amount("advance_tax")?.let { return it }
        f.requireAmounts("tax_total")
        return null
    }

    private fun codeOf(
        f: ItemFields,
        key: String,
    ): String? {
        val codes = run.params.list("employment.codes")
        val code = f.text(key) ?: return codes.first()
        if (code in codes) return code
        run.error("item_field_missing", f.ref)
        return null
    }

    /** The share of the base that is taxable for an employment code: 10% for a seafarer (code 103), all of it otherwise. */
    fun basePercent(code: String): BigDecimal? =
        if (code == run.params.text("employment.code.seafarer")) run.params.number("employment.seafarer_base_percent") else null

    private fun otherRows(f: ItemFields): List<OtherRow> =
        OTHER_ROWS.mapNotNull { row ->
            val eik = f.text("${row}_eik")
            val gross = f.amount("${row}_income")
            if (eik == null && gross == null) return@mapNotNull null
            if (eik == null || gross == null) {
                f.requireText("${row}_eik")
                f.requireAmounts("${row}_income")
                return@mapNotNull null
            }
            val code = codeOf(f, "${row}_code") ?: return@mapNotNull null
            OtherRow(f, eik, code, gross, f.amount("${row}_contributions") ?: BigDecimal.ZERO)
        }

    /**
     * The certificates not to count: one from an employer whose income another certificate lists in its rows (the
     * main employer's reconciled row wins), and a second certificate from the same employer. Records
     * `employer_income_on_main_certificate` when the amounts agree and `duplicate_employer_income` when they do not,
     * or when the same employer appears more than once.
     */
    private fun duplicates(
        fields: List<ItemFields>,
        others: List<OtherRow>,
    ): Set<String> {
        val skipped = mutableSetOf<String>()
        val seen = mutableMapOf<String, ItemFields>()
        for (f in fields) {
            val eik = f.text("employer_eik") ?: continue
            val listing = others.filter { it.eik == eik && it.listedBy.ref != f.ref && sameYear(it.listedBy, f) }
            if (listing.isNotEmpty()) {
                skipped += f.ref
                listedElsewhere(f, listing)
                continue
            }
            val first = seen[eik]
            if (first != null && sameYear(first, f)) {
                skipped += f.ref
                run.warning("duplicate_employer_income", first.ref, f.ref)
            } else {
                seen[eik] = f
            }
        }
        return skipped
    }

    private fun listedElsewhere(
        f: ItemFields,
        listing: List<OtherRow>,
    ) {
        val own = f.amount("taxable_income")
        val row = listing.singleOrNull()
        val agrees = row != null && own != null && (own - row.gross).abs() <= ONE_UNIT
        val refs = (listOf(f.ref) + listing.map { it.listedBy.ref }).toTypedArray()
        if (agrees) run.warning("employer_income_on_main_certificate", *refs) else run.warning("duplicate_employer_income", *refs)
    }

    private fun sameYear(
        a: ItemFields,
        b: ItemFields,
    ): Boolean {
        val ya = a.text("tax_year")
        val yb = b.text("tax_year")
        return ya == null || yb == null || ya == yb
    }

    companion object {
        /** The field prefixes of the rows for other employers an item can carry (documents.yaml). */
        val OTHER_ROWS = listOf("other_1", "other_2")

        /** Row values are cut to whole units on the certificate (row 17), so amounts within one unit agree. */
        val ONE_UNIT: BigDecimal = BigDecimal.ONE

        /** Adds the relief rows of one item (certificate or NRA statement row) to [into], by relief key. */
        fun noteReliefs(
            into: MutableMap<String, EmployerRelief>,
            f: ItemFields,
        ) {
            RELIEF_FIELDS.forEach { (field, key) ->
                val amount = f.amount(field)?.takeIf { it.signum() != 0 } ?: return@forEach
                val before = into[key]
                into[key] =
                    EmployerRelief(Money.round((before?.amount ?: BigDecimal.ZERO) + amount), (before?.refs.orEmpty() + f.ref).distinct())
            }
        }

        /** True when the item says its employer was the main one on 31 December (the box; `reconciliation_done` of old items). */
        fun isMainEmployer(f: ItemFields): Boolean = f.optionalFlag("main_employer") ?: f.flag("reconciliation_done")

        /** Certificate relief rows (2025 edition) and the relief rule they are: 7, 8, 9, 10, 12 (total of 12.1-12.3), 13, 14. */
        val RELIEF_FIELDS: List<Pair<String, String>> =
            listOf(
                "relief_working_capacity" to "working_capacity",
                "relief_voluntary_pension" to "voluntary_pension",
                "relief_voluntary_insurance" to "voluntary_insurance",
                "relief_pension_service" to "pension_service",
                "relief_donations" to "donations",
                "relief_children" to "children",
                "relief_children_disabled" to "children_disabled",
            )
    }
}
