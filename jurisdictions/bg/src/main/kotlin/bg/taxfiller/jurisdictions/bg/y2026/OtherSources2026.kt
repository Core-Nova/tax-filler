package bg.taxfiller.jurisdictions.bg.y2026

import java.math.BigDecimal

/**
 * Income from other sources under чл. 35 ЗДДФЛ (Appendix 6). Two sources, both read here:
 * - the certificate under чл. 45, ал. 7 (образец № 4, `sb_45_7`), issued by an enterprise or self-insured payer on
 *   request: one income per filled row (601 compensation for lost profits and penalties, 603 interest, 604 production
 *   dividends of cooperatives, 605 intellectual property by inheritance, 606 other sources); row 6, the advance tax under
 *   чл. 44а, goes with the first income of the certificate;
 * - a typed entry (`other_income`) per income without such a certificate: code, amount, payer, tax withheld. An entry from
 *   a payer whose certificate is there is not counted again (`other_income_covered_by_certificate`).
 * The taxable income is the gross amount (no statutory expenses; handbook 2026, fiche II.III.12).
 */
class OtherSources2026(
    private val run: Run2026,
    private val codes: IncomeCodes2026,
) {
    fun read(): List<PayerIncome> {
        val certificates = run.itemsOf(CERTIFICATE).map { ItemFields(run, it) }
        val covered = certificates.mapNotNull { it.text("payer_eik") }.toSet()
        return certificates.flatMap { certificate(it) } +
            run.itemsOf(TYPED).mapNotNull { typed(ItemFields(run, it), covered) }
    }

    /** True when the case has a certificate or a typed entry of чл. 35 income. */
    fun any(): Boolean = run.itemsOf(CERTIFICATE).isNotEmpty() || run.itemsOf(TYPED).isNotEmpty()

    /** Every item of these types, for the warning when the answers do not include other income. */
    fun refs(): List<String> = (run.itemsOf(CERTIFICATE) + run.itemsOf(TYPED)).map { "item:${it.id}" }

    private fun certificate(f: ItemFields): List<PayerIncome> {
        f.warnOtherYear()
        val rows =
            run.params.list("income.codes.other").mapNotNull { code ->
                val gross = f.amount("income_$code")?.takeIf { it.signum() > 0 } ?: return@mapNotNull null
                code to gross
            }
        if (rows.isEmpty()) {
            run.error("certificate_columns_empty", f.ref)
            return emptyList()
        }
        val tax = f.amount("tax_withheld") ?: BigDecimal.ZERO
        return rows.mapIndexed { index, (code, gross) ->
            PayerIncome(
                refs = listOf(f.ref),
                coded = codes.ofOther(code),
                gross = gross,
                contributions = BigDecimal.ZERO,
                withheld = if (index == 0) tax else BigDecimal.ZERO,
                payerEik = f.text("payer_eik"),
                payerName = f.text("payer_name"),
            )
        }
    }

    private fun typed(
        f: ItemFields,
        covered: Set<String>,
    ): PayerIncome? {
        val payer = f.text("payer_eik")
        if (payer != null && payer in covered) {
            run.warning("other_income_covered_by_certificate", f.ref)
            return null
        }
        val code = f.requireText("income_code") ?: return null
        if (!f.requireAmounts("amount")) return null
        if (!codes.isOther(code)) {
            run.error("item_field_missing", f.ref)
            return null
        }
        return PayerIncome(
            refs = listOf(f.ref),
            coded = codes.ofOther(code),
            gross = f.amount("amount") ?: return null,
            contributions = BigDecimal.ZERO,
            withheld = f.amount("tax_withheld") ?: BigDecimal.ZERO,
            payerEik = payer,
            payerName = f.text("payer_name"),
        )
    }

    companion object {
        const val CERTIFICATE = "sb_45_7"
        const val TYPED = "other_income"
    }
}
