package bg.taxfiller.jurisdictions.bg.y2026

import bg.taxfiller.jurisdictions.bg.Money
import java.math.BigDecimal

/**
 * Business income the person types per income code because no payer document exists (`own_business_income`): the
 * self-insured person who declared it to the payers gets neither a payment slip nor a certificate (the forms' notes;
 * чл. 45, ал. 6 [verify]), and a person paid by private people or clients abroad has no document at all. One entry per
 * code (and per payer when the person wants Appendix 3 Part I to list it); the code gives the statutory expense rate.
 * The contributions of a self-insured person come from the yearly balance (F6, F7 and [Equalisation2026]), not from
 * the entry, so they are never counted twice.
 */
class OwnBusinessIncome2026(
    private val run: Run2026,
    private val codes: IncomeCodes2026,
) {
    val items: List<ItemFields> by lazy { run.itemsOf(TYPE).map { ItemFields(run, it) } }

    fun read(): List<PayerIncome> = items.mapNotNull { entry(it) }

    /**
     * F5 against the entries: when entries exist they are the typed income and F5 is not counted; an F5 that differs by
     * more than one unit from the entries that name no payer is flagged (`typed_income_differs`).
     */
    fun checkAgainstF5(entries: List<PayerIncome>) {
        val f5 = run.amountAnswer("F5") ?: return
        val unnamed = entries.filter { it.payerEik == null }
        val sum = unnamed.fold(BigDecimal.ZERO) { acc, p -> acc + p.gross }
        if ((Money.round(sum) - Money.round(f5)).abs() > EmploymentCertificates2026.ONE_UNIT) {
            run.warning("typed_income_differs", *(listOf("answer:F5") + entries.flatMap { it.refs }).toTypedArray())
        }
    }

    private fun entry(f: ItemFields): PayerIncome? {
        f.warnOtherYear()
        val code = f.requireText("income_code") ?: return null
        if (!f.requireAmounts("gross_amount")) return null
        if (!codes.known(code) || codes.of(code).rent) {
            run.error("item_field_missing", f.ref)
            return null
        }
        return PayerIncome(
            refs = listOf(f.ref),
            coded = codes.of(code),
            gross = f.amount("gross_amount") ?: return null,
            contributions = BigDecimal.ZERO,
            withheld = BigDecimal.ZERO,
            payerEik = f.text("payer_eik"),
            payerName = f.text("payer_name"),
        )
    }

    companion object {
        const val TYPE = "own_business_income"
    }
}
