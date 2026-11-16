package bg.taxfiller.engine.model

import bg.taxfiller.engine.Text
import bg.taxfiller.engine.rules.Money
import com.fasterxml.jackson.core.JsonGenerator
import com.fasterxml.jackson.databind.JsonSerializer
import com.fasterxml.jackson.databind.SerializerProvider
import com.fasterxml.jackson.databind.annotation.JsonSerialize
import java.math.BigDecimal

/** Money travels as a string with 2 decimals, never as a JSON number. */
class MoneySerializer : JsonSerializer<BigDecimal>() {
    override fun serialize(
        value: BigDecimal,
        gen: JsonGenerator,
        serializers: SerializerProvider,
    ) = gen.writeString(Money.round(value).toPlainString())
}

enum class IncomeCategory { EMPLOYMENT, FREELANCE, RENT }

data class Income(
    val id: String,
    val category: IncomeCategory,
    val appendix: String,
    val refs: List<String>,
    @get:JsonSerialize(using = MoneySerializer::class) val gross: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val statutoryExpenses: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val contributions: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val taxable: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val taxWithheld: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val advancePaid: BigDecimal,
)

data class Relief(
    val key: String,
    val article: String,
    @get:JsonSerialize(using = MoneySerializer::class) val claimed: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val allowed: BigDecimal,
    /** Part of [allowed] the employer already applied (certificate with annual reconciliation); not applied twice. */
    @get:JsonSerialize(using = MoneySerializer::class) val alreadyApplied: BigDecimal,
    val refs: List<String>,
)

data class Discount(
    val eligible: Boolean,
    @get:JsonSerialize(using = MoneySerializer::class) val amount: BigDecimal,
)

data class TaxResult(
    /** The rate in percent as text, for example "10". */
    val rate: String,
    @get:JsonSerialize(using = MoneySerializer::class) val due: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val withheld: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val advancePaid: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val credits: BigDecimal,
    /** Below 0 a refund, above 0 to pay. */
    @get:JsonSerialize(using = MoneySerializer::class) val result: BigDecimal,
    val discount: Discount,
)

/** One row of form 2001 filled from the computation: a stable code, the label, the amount and where it came from. */
data class FormRow(
    val code: String,
    val label: Text,
    @get:JsonSerialize(using = MoneySerializer::class) val value: BigDecimal,
    val refs: List<String>,
)

/** One line of the explanation: what was computed, from which steps, on which article. */
data class Step(
    val id: String,
    val label: Text,
    @get:JsonSerialize(using = MoneySerializer::class) val value: BigDecimal,
    val article: String?,
    val inputs: List<String>,
    val refs: List<String>,
)

enum class Severity { ERROR, WARNING }

data class Issue(
    val severity: Severity,
    val code: String,
    val refs: List<String>,
    val text: Text,
)

enum class MissingKind { QUESTION, DOCUMENT, DETAIL }

data class Missing(
    val kind: MissingKind,
    val key: String,
    val reason: Text,
    val refs: List<String>,
)

data class Computation(
    val taxYear: Int,
    val currency: String,
    val packVersion: String,
    val incomes: List<Income>,
    @get:JsonSerialize(using = MoneySerializer::class) val totalBase: BigDecimal,
    val reliefs: List<Relief>,
    @get:JsonSerialize(using = MoneySerializer::class) val taxableBase: BigDecimal,
    val tax: TaxResult,
    /** Self-insured equalisation (H16); null until it is built. */
    val equalisation: Any?,
    val formRows: List<FormRow>,
    /** Appendices of the form that have at least one non-zero row (form Part III), such as "1" or "4". */
    val appendices: List<String>,
    val steps: List<Step>,
    val issues: List<Issue>,
    val verify: List<String>,
)
