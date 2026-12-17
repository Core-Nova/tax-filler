package bg.taxfiller.jurisdictions.xt

import bg.taxfiller.jurisdiction.CalculationInput
import bg.taxfiller.jurisdiction.CalculationResult
import bg.taxfiller.jurisdiction.CaseDocumentItem
import bg.taxfiller.jurisdiction.Computation
import bg.taxfiller.jurisdiction.ComputationIssue
import bg.taxfiller.jurisdiction.EstimateRequest
import bg.taxfiller.jurisdiction.ExplanationStep
import bg.taxfiller.jurisdiction.IssueSeverity
import bg.taxfiller.jurisdiction.JurisdictionPack
import bg.taxfiller.jurisdiction.MissingItem
import bg.taxfiller.jurisdiction.PackParameter
import bg.taxfiller.jurisdiction.TaxCalculator
import bg.taxfiller.jurisdiction.TaxSummary
import java.math.BigDecimal
import java.math.RoundingMode
import java.time.LocalDate
import java.util.concurrent.ConcurrentHashMap

/** An amount and where it came from (`item:<id>` or `answer:<key>`). */
private data class Sourced(
    val amount: BigDecimal,
    val refs: List<String>,
)

/**
 * The XT tax (fictional, CY21): wages from the `xt_wage_statement` documents, else the answer W2; tax due is
 * `tax.rate` of the wages (half up to cents); the balance is the tax due less the tax withheld (documents, else W3).
 * Pure: no clock, no state besides the parsed packs.
 */
class XtCalculator : TaxCalculator {
    private val packs = ConcurrentHashMap<String, XtPack>()

    override fun calculate(
        pack: JurisdictionPack,
        input: CalculationInput,
    ): CalculationResult {
        val files = packs.computeIfAbsent(pack.checksum) { XtPack.of(pack) }
        val rate = files.parameter(RATE)
        val wages = amount(input, WAGES_FIELD, WAGES_ANSWER)
        val withheld = amount(input, WITHHELD_FIELD, WITHHELD_ANSWER)
        val taxDue = (wages.amount * rate.value).setScale(2, RoundingMode.HALF_UP)
        val balance = taxDue - withheld.amount
        val tree = mapOf("wages" to wages.amount.cents(), "taxDue" to taxDue, "withheld" to withheld.amount.cents(), "balance" to balance)
        val steps =
            listOf(
                step(files, "wages", wages.amount, null, wages.refs),
                step(files, "tax_due", taxDue, rate.legalRef, wages.refs),
                step(files, "withheld", withheld.amount, null, withheld.refs),
                step(files, "balance", balance, null, wages.refs + withheld.refs),
            )
        val issues = issues(files, wages, withheld)
        val rows = formRows(files, tree)
        val document = document(pack, tree, rows, steps, issues)
        val computation =
            Computation(
                jurisdiction = pack.header.key,
                packVersion = pack.header.version,
                packChecksum = pack.checksum,
                currency = pack.header.currency,
                summary = TaxSummary(wages.amount.cents(), taxDue, balance),
                tree = tree,
                steps = steps,
                issues = issues,
                verify = emptyList(),
                document = document,
            )
        return CalculationResult(computation, emptyList())
    }

    override fun estimate(
        pack: JurisdictionPack,
        request: EstimateRequest,
    ): CalculationInput {
        val wages = request.amounts[ESTIMATE_WAGES] ?: return CalculationInput(answers = mapOf(HAS_WAGES to "no"))
        val withheld = request.amounts[ESTIMATE_WITHHELD] ?: BigDecimal.ZERO
        return CalculationInput(
            answers =
                mapOf(
                    HAS_WAGES to "yes",
                    WAGES_ANSWER to wages.toPlainString(),
                    WITHHELD_ANSWER to withheld.toPlainString(),
                ),
        )
    }

    override fun missing(
        pack: JurisdictionPack,
        input: CalculationInput,
    ): List<MissingItem> = emptyList()

    override fun parameter(
        pack: JurisdictionPack,
        key: String,
        on: LocalDate?,
    ): PackParameter? = packs.computeIfAbsent(pack.checksum) { XtPack.of(pack) }.packParameter(key)

    private fun amount(
        input: CalculationInput,
        field: String,
        answer: String,
    ): Sourced {
        val items = input.items.filter { it.docType == DOC_TYPE }
        if (items.isNotEmpty()) return Sourced(items.sumOf { money(it, field) }, items.map { "item:${it.id}" })
        val answered = input.answers[answer]?.toString()?.toBigDecimalOrNull() ?: return Sourced(BigDecimal.ZERO, emptyList())
        return Sourced(answered, listOf("answer:$answer"))
    }

    private fun money(
        item: CaseDocumentItem,
        field: String,
    ): BigDecimal = item.fields[field]?.toBigDecimalOrNull() ?: BigDecimal.ZERO

    private fun step(
        files: XtPack,
        id: String,
        value: BigDecimal,
        legalRef: String?,
        refs: List<String>,
    ) = ExplanationStep(id, files.text("steps", id), value.cents(), legalRef, emptyList(), refs)

    private fun issues(
        files: XtPack,
        wages: Sourced,
        withheld: Sourced,
    ): List<ComputationIssue> =
        if (withheld.amount > wages.amount) {
            listOf(ComputationIssue(IssueSeverity.ERROR, WITHHELD_TOO_HIGH, withheld.refs, files.text("issues", WITHHELD_TOO_HIGH)))
        } else {
            emptyList()
        }

    private fun document(
        pack: JurisdictionPack,
        tree: Map<String, BigDecimal>,
        rows: List<XtRow>,
        steps: List<ExplanationStep>,
        issues: List<ComputationIssue>,
    ) = XtReturn(
        country = pack.header.key.country.value,
        taxYear = pack.header.key.taxYear,
        packVersion = pack.header.version,
        packChecksum = pack.checksum,
        currency = pack.header.currency.currencyCode,
        wages = tree.getValue("wages").toPlainString(),
        taxDue = tree.getValue("taxDue").toPlainString(),
        withheld = tree.getValue("withheld").toPlainString(),
        balance = tree.getValue("balance").toPlainString(),
        formRows = rows,
        steps = steps.map { XtStep(it.id, it.label.byLanguage, it.value.toPlainString(), it.legalRef, it.refs) },
        issues = issues.map { XtIssue(it.severity.name, it.code, it.refs, it.text.byLanguage) },
        verify = emptyList(),
    )

    /** Question keys, document fields and parameter names of the XT pack. */
    companion object {
        const val HAS_WAGES = "W1"
        const val WAGES_ANSWER = "W2"
        const val WITHHELD_ANSWER = "W3"
        const val DOC_TYPE = "xt_wage_statement"
        const val WAGES_FIELD = "gross_wages"
        const val WITHHELD_FIELD = "tax_withheld"
        const val RATE = "tax.rate"
        const val WITHHELD_TOO_HIGH = "withheld_exceeds_wages"

        /** The estimate's amounts, by the names of tax-engine's `/v1/estimate` body. */
        const val ESTIMATE_WAGES = "employmentTaxable"
        const val ESTIMATE_WITHHELD = "employmentTaxWithheld"
    }
}

/** [this] with exactly two decimals (half up); amounts read from text may have fewer or more. */
internal fun BigDecimal.cents(): BigDecimal = setScale(2, RoundingMode.HALF_UP)
