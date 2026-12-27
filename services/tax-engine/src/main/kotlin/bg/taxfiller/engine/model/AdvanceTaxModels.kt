package bg.taxfiller.engine.model

import bg.taxfiller.jurisdiction.LocalText
import com.fasterxml.jackson.databind.annotation.JsonDeserialize
import com.fasterxml.jackson.databind.annotation.JsonSerialize
import java.math.BigDecimal

/**
 * Income of one kind received in a quarter (TX23). [kind] is one of the pack's kinds. [payerWithholds]: the payer is an enterprise or
 * self-insured and kept the tax, so it is no part of the person's own advance; [withheld] is what was kept.
 */
data class AdvanceTaxIncome(
    val kind: String,
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val amount: BigDecimal,
    val payerWithholds: Boolean = false,
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val withheld: BigDecimal? = null,
    val ref: String? = null,
) {
    override fun toString(): String = "AdvanceTaxIncome(kind=$kind)"
}

/**
 * One quarter: its incomes, the person's own compulsory [contributions] for its months, the advance tax already [paid] for it. An empty
 * list says that there was no income; [incomes] left out says that they are not known, and then only [paid] counts, in the sums of the year.
 */
data class AdvanceTaxQuarterInput(
    val quarter: Int,
    val incomes: List<AdvanceTaxIncome>? = null,
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val contributions: BigDecimal? = null,
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val paid: BigDecimal = Amounts.NONE,
) {
    override fun toString(): String = "AdvanceTaxQuarterInput(quarter=$quarter)"
}

/** The quarters of the year so far, each once. No name or identifier: the calculation needs none. */
data class AdvanceTaxInput(
    val quarters: List<AdvanceTaxQuarterInput>,
)

/** A quarter of the year for the form: [due] is null for a quarter without advance tax by law. */
data class AdvanceTaxQuarterDate(
    val quarter: Int,
    val period: String,
    val due: RuleDueDate?,
)

/** Whether a quarter brings advance tax: owed, nothing owed, or a quarter without advance tax by law. */
enum class AdvanceTaxStatus { OWED, NOTHING_OWED, NO_ADVANCE_BY_LAW }

/** One income less its statutory expenses. */
data class AdvanceTaxLine(
    val kind: String,
    val name: LocalText,
    val group: String,
    val ref: String?,
    @get:JsonSerialize(using = MoneySerializer::class) val amount: BigDecimal,
    val expensePercent: String,
    @get:JsonSerialize(using = MoneySerializer::class) val expenses: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val taxable: BigDecimal,
    val payerWithholds: Boolean,
    @get:JsonSerialize(using = MoneySerializer::class) val withheld: BigDecimal,
    val explanation: LocalText,
    val legalRef: String,
)

/** The tax under one article: [taxable] less [contributions] is [base]. */
data class AdvanceTaxGroup(
    val group: String,
    val name: LocalText,
    @get:JsonSerialize(using = MoneySerializer::class) val taxable: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val contributions: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val base: BigDecimal,
    val percent: String,
    @get:JsonSerialize(using = MoneySerializer::class) val tax: BigDecimal,
    val explanation: LocalText,
    val legalRef: String,
)

/** Sums of a quarter, or of the year up to it. [base] and [tax] are the person's own; [withheld] is what payers kept. */
data class AdvanceTaxSums(
    @get:JsonSerialize(using = MoneySerializer::class) val income: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val expenses: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val taxable: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val contributions: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val base: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val tax: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val withheld: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val paid: BigDecimal,
) {
    operator fun plus(other: AdvanceTaxSums): AdvanceTaxSums =
        AdvanceTaxSums(
            income + other.income,
            expenses + other.expenses,
            taxable + other.taxable,
            contributions + other.contributions,
            base + other.base,
            tax + other.tax,
            withheld + other.withheld,
            paid + other.paid,
        )

    /** Nothing yet. */
    companion object {
        val NONE =
            AdvanceTaxSums(
                Amounts.NONE,
                Amounts.NONE,
                Amounts.NONE,
                Amounts.NONE,
                Amounts.NONE,
                Amounts.NONE,
                Amounts.NONE,
                Amounts.NONE,
            )
    }
}

/** A cell of the form: [part] and [column] of the paper form; [row] is null while the pack does not know its number. */
data class AdvanceTaxCell(
    val key: String,
    val part: String,
    val row: String?,
    val column: String?,
    val name: LocalText,
    val value: String,
    val verify: Boolean,
)

/** A computed quarter. [toPay] and [overpaid] compare the tax with what was paid for the quarter. */
data class AdvanceTaxQuarter(
    val quarter: Int,
    val period: String,
    val status: AdvanceTaxStatus,
    val explanation: LocalText,
    val lines: List<AdvanceTaxLine>,
    val groups: List<AdvanceTaxGroup>,
    val sums: AdvanceTaxSums,
    val yearToDate: AdvanceTaxSums,
    @get:JsonSerialize(using = MoneySerializer::class) val toPay: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val overpaid: BigDecimal,
    val due: RuleDueDate?,
    val cells: List<AdvanceTaxCell>,
)

/** The computed quarters. [topics] picks the unconfirmed rules that were used. */
data class AdvanceTaxComputed(
    val quarters: List<AdvanceTaxQuarter>,
    val findings: List<RuleFinding>,
    val topics: Set<String>,
) {
    val blocked: Boolean get() = findings.any { it.severity == RuleSeverity.BLOCKS_FILING }
}
