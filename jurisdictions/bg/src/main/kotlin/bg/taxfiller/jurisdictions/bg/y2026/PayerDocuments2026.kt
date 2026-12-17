package bg.taxfiller.jurisdictions.bg.y2026

import java.math.BigDecimal

/** One income a payer's document gives: one column of a certificate, one payment slip, or one legacy certificate. */
data class PayerIncome(
    val refs: List<String>,
    val coded: CodedRate,
    val gross: BigDecimal,
    val contributions: BigDecimal,
    val withheld: BigDecimal,
    val payerEik: String?,
    val payerName: String?,
)

/**
 * Reads the documents of payers of business and rent income:
 * - the certificate under чл. 45, ал. 5 (образец № 3, `sb_45_5`): one income per filled column, the code from the
 *   column ([IncomeCodes2026.ofColumn]); rows 1 gross, 2 contributions, 3 tax (чл. 43) or, in the rent column, 4 (чл. 44);
 * - the payment slip (образец № 3а, `smetka_izplateni_sumi`): one income per slip, the code from the rate of row 2; a slip
 *   from a payer whose annual certificate is there is not counted again;
 * - the retired `sb_45_4` of items confirmed before: one income, the code from `income_code` or from the answers as before
 *   (F2 companies = business with the code of F1, R2 company = rent; both = not guessed).
 */
class PayerDocuments2026(
    private val run: Run2026,
    private val codes: IncomeCodes2026,
) {
    fun read(): List<PayerIncome> {
        val certificates = run.itemsOf(CERTIFICATE).map { ItemFields(run, it) }
        val legacy = run.itemsOf(LEGACY_CERTIFICATE).map { ItemFields(run, it) }
        val covered = (certificates + legacy).mapNotNull { it.text("payer_eik") }.toSet()
        return certificates.flatMap { certificate(it) } +
            legacy.mapNotNull { legacyCertificate(it) } +
            run.itemsOf(SLIP).mapNotNull { slip(ItemFields(run, it), covered) }
    }

    /** True when the case has any document of a payer of business or rent income. */
    fun any(): Boolean = TYPES.any { run.itemsOf(it).isNotEmpty() }

    private fun certificate(f: ItemFields): List<PayerIncome> {
        f.warnOtherYear()
        val incomes =
            COLUMNS.mapNotNull { column ->
                val suffix = column.removePrefix(COLUMN_PREFIX)
                val gross = f.amount("income_$suffix")?.takeIf { it.signum() > 0 } ?: return@mapNotNull null
                PayerIncome(
                    refs = listOf(f.ref),
                    coded = codes.ofColumn(column, f.text("code_$suffix"), f.ref),
                    gross = gross,
                    contributions = f.amount("contributions_$suffix") ?: BigDecimal.ZERO,
                    withheld = f.amount("tax_$suffix") ?: BigDecimal.ZERO,
                    payerEik = f.text("payer_eik"),
                    payerName = f.text("payer_name"),
                )
            }
        if (incomes.isEmpty()) run.error("certificate_columns_empty", f.ref)
        return incomes
    }

    private fun slip(
        f: ItemFields,
        covered: Set<String>,
    ): PayerIncome? {
        val payer = f.text("payer_eik")
        if (payer != null && payer in covered) {
            run.warning("slip_covered_by_certificate", f.ref)
            return null
        }
        if (!f.requireAmounts("gross_amount")) return null
        val gross = f.amount("gross_amount") ?: return null
        val coded = slipCode(f, gross) ?: return null
        return PayerIncome(
            refs = listOf(f.ref),
            coded = coded,
            gross = gross,
            contributions = f.amount("contributions_withheld") ?: BigDecimal.ZERO,
            withheld = f.amount("tax_withheld") ?: BigDecimal.ZERO,
            payerEik = payer,
            payerName = f.text("payer_name"),
        )
    }

    /**
     * Row 2 as an amount gives the rate; an item confirmed before this edition may carry `expense_percent` instead. With
     * neither and no code chosen, the answers decide as they did before (business with the code of F1, else rent).
     */
    private fun slipCode(
        f: ItemFields,
        gross: BigDecimal,
    ): CodedRate? {
        val chosen = f.text("income_code")
        val expenses = f.amount("statutory_expenses")
        val rate = if (expenses != null) codes.slipRate(gross, expenses) else f.amount("expense_percent")
        if (expenses != null && rate == null && !codes.known(chosen)) {
            run.error("slip_expense_rate_unknown", f.ref)
            return null
        }
        if (rate == null && !codes.known(chosen)) return fromAnswers(f)
        return codes.ofSlip(rate, chosen, f.ref)
    }

    private fun legacyCertificate(f: ItemFields): PayerIncome? {
        f.warnOtherYear()
        if (!f.requireAmounts("gross_total", "tax_withheld")) return null
        val chosen = f.text("income_code")
        val coded = if (codes.known(chosen)) codes.of(chosen!!) else fromAnswers(f) ?: return null
        return PayerIncome(
            refs = listOf(f.ref),
            coded = coded,
            gross = f.amount("gross_total") ?: return null,
            contributions = if (coded.rent) BigDecimal.ZERO else f.amount("contributions_withheld") ?: BigDecimal.ZERO,
            withheld = f.amount("tax_withheld") ?: return null,
            payerEik = f.text("payer_eik"),
            payerName = f.text("payer_name"),
        )
    }

    /** The code the answers give a document that names none: business (F2 companies) or rent (R2 company); both is not guessed. */
    private fun fromAnswers(f: ItemFields): CodedRate? {
        val business = run.includes("S1", "freelance") && run.includes("F2", "companies")
        val rent = run.includes("S1", "rent") && (run.eq("R2", "company") || run.eq("R2", "both"))
        return when {
            business && rent -> null.also { run.error("income_kind_ambiguous", f.ref) }
            business -> codes.fromAnswers()?.let { codes.of(it) } ?: null.also { run.error("answer_missing", "answer:F1") }
            rent -> codes.rentFromPerson()
            else -> null.also { run.warning("income_item_unused", f.ref) }
        }
    }

    companion object {
        const val CERTIFICATE = "sb_45_5"
        const val LEGACY_CERTIFICATE = "sb_45_4"
        const val SLIP = "smetka_izplateni_sumi"
        private val TYPES = listOf(CERTIFICATE, LEGACY_CERTIFICATE, SLIP)

        /** The columns of образец № 3 (parameters `income.column.*`); the part after the prefix is the field suffix. */
        private val COLUMNS = listOf("c301", "c302_305", "c306_307", "c401_403")
        private const val COLUMN_PREFIX = "c"
    }
}
