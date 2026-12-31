package bg.taxfiller.jurisdictions.bg.model

import bg.taxfiller.jurisdictions.bg.Money
import com.fasterxml.jackson.annotation.JsonInclude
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

/** OTHER = income from other sources under чл. 35 ЗДДФЛ (Appendix 6, codes 601 to 606). */
enum class IncomeCategory { EMPLOYMENT, FREELANCE, RENT, TRANSFER, OTHER }

/**
 * One income of the return. [code] is the income code of the Appendix 3, 4 or 6 code table (304, 3061, 401, 603...) when
 * the engine knows it, [expenseRate] the statutory expense rate in percent as text ("25"; for Appendix 3 it names the
 * column of Part II; null for Appendix 6, which has no expenses), [payerEik] and [payerName] the payer's document data
 * (Appendix 3 Part I lists payers of codes 304 and 307). All four are null for employment and sales, and when a document
 * does not tell them.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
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
    val code: String? = null,
    val expenseRate: String? = null,
    val payerEik: String? = null,
    val payerName: String? = null,
)

enum class TransferKind { REAL_ESTATE, SECURITIES }

/**
 * One sale reported in appendix 5 (H18): a property, or one lot of shares, funds, currency or crypto. [proceeds] and
 * [cost] are the person's part (a share of a co-owned property is applied). [gain] is signed (proceeds minus
 * acquisition cost). [exemption] names why the gain is not taxed (a code of the rule pack), null when taxed. [code] is
 * the Appendix 5 income code (Table 1: 501, 502; Table 2: 508, 5082, 509). For a property: [statutoryExpenses] is
 * Table 1 column 6, [received] column 7 (code 502 only: the part of the price received in the year) and [taxable]
 * column 9. A lot has neither expenses nor a taxable amount of its own: Table 2 nets gains and losses of the year
 * ([SecuritiesTable]). Taxed amounts reach the base through the incomes of category TRANSFER.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class Transfer(
    val id: String,
    val kind: TransferKind,
    val refs: List<String>,
    @get:JsonSerialize(using = MoneySerializer::class) val proceeds: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val cost: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val gain: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val exemptGain: BigDecimal,
    @get:JsonInclude(JsonInclude.Include.ALWAYS) val exemption: String?,
    val code: String,
    @get:JsonSerialize(using = MoneySerializer::class) val statutoryExpenses: BigDecimal? = null,
    @get:JsonSerialize(using = MoneySerializer::class) val received: BigDecimal? = null,
    @get:JsonSerialize(using = MoneySerializer::class) val taxable: BigDecimal? = null,
)

/** One row of Appendix 5 Table 2: the taxed lots of one income code (columns 3 to 6). */
data class SecuritiesRow(
    val code: String,
    @get:JsonSerialize(using = MoneySerializer::class) val proceeds: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val cost: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val gains: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val losses: BigDecimal,
    val refs: List<String>,
)

/**
 * Appendix 5 Table 2 (чл. 33, ал. 3): one row per code, then row 4 (the sums [gains] and [losses] of all codes), row 5
 * [net] (gains less losses, never below 0), row 6 [expenses] (10% of row 5) and row 7 [taxable] (row 5 less row 6).
 * Exempt lots (regulated market, чл. 13) are in no row.
 */
data class SecuritiesTable(
    val rows: List<SecuritiesRow>,
    @get:JsonSerialize(using = MoneySerializer::class) val gains: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val losses: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val net: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val expenses: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val taxable: BigDecimal,
    val refs: List<String>,
)

/** What limits the insurable income of the self-insured year. */
enum class InsurableLimit { NONE, MINIMUM, MAXIMUM, EMPLOYMENT }

/** One month of the equalisation table with the minimum and maximum insurable income of that month. */
data class EqualisationMonth(
    val month: Int,
    @get:JsonSerialize(using = MoneySerializer::class) val minimum: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val maximum: BigDecimal,
    /** The monthly insurable income the advance contributions were paid on. */
    @get:JsonSerialize(using = MoneySerializer::class) val advanceIncome: BigDecimal,
    /** The insurable income from employment in the month, when it is given by month (F8, L3-06). */
    @get:JsonInclude(JsonInclude.Include.NON_NULL)
    @get:JsonSerialize(using = MoneySerializer::class)
    val employmentIncome: BigDecimal? = null,
)

/**
 * The yearly equalisation of a self-insured person (H16): contributions due on the final insurable income
 * against the advance contributions paid. [balance] above 0 is still to pay, below 0 overpaid. [contributionsDue]
 * is the full amount for the year and is what reduces the tax base. [sicknessDue] is there only for who also insures
 * themselves for sickness and maternity (F3A, L3-07) and is part of [contributionsDue].
 */
data class Equalisation(
    val months: List<EqualisationMonth>,
    @get:JsonSerialize(using = MoneySerializer::class) val activityIncome: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val employmentIncome: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val minimumTotal: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val maximumTotal: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val insurableIncome: BigDecimal,
    val limit: InsurableLimit,
    @get:JsonSerialize(using = MoneySerializer::class) val pensionDue: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val healthDue: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val contributionsDue: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val advancePaid: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val balance: BigDecimal,
    val refs: List<String>,
    @get:JsonInclude(JsonInclude.Include.NON_NULL)
    @get:JsonSerialize(using = MoneySerializer::class)
    val sicknessDue: BigDecimal? = null,
)

/**
 * One document behind a relief, with the data Appendix 10 asks for it: for home repair (Part VIII т. 6) the
 * document's number and date, the issuer's EIK and the total paid by the document; for young families (Part V) the
 * bank certificate's contract number and date, the bank's EIK and the interest on the first part of the principal.
 * Null text values were not given. The issuer's name and a personal number never reach the engine (filing-service
 * leaves out `*_name` and `*_egn` fields), so they are not here.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class ReliefDocument(
    val id: String,
    val refs: List<String>,
    val number: String?,
    val date: String?,
    val issuerEik: String?,
    @get:JsonSerialize(using = MoneySerializer::class) val amount: BigDecimal,
)

data class Relief(
    val key: String,
    val article: String,
    @get:JsonSerialize(using = MoneySerializer::class) val claimed: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val allowed: BigDecimal,
    /** Part of [allowed] the employer already applied (certificate with annual reconciliation); not applied twice. */
    @get:JsonSerialize(using = MoneySerializer::class) val alreadyApplied: BigDecimal,
    val refs: List<String>,
    /** The documents the claim was made of (home repair, mortgage certificate); left out of the JSON when there are none. */
    @get:JsonInclude(JsonInclude.Include.NON_EMPTY) val documents: List<ReliefDocument> = emptyList(),
    /**
     * Children reliefs only, when this person uses the remainder another parent left (answer L1 "partly"): the part the other
     * parent used (Appendix 10 Part VI row 4, Part VII row 3); [claimed] is then the full amount minus it. Left out otherwise.
     */
    @get:JsonInclude(JsonInclude.Include.NON_NULL)
    @get:JsonSerialize(using = MoneySerializer::class)
    val usedByOther: BigDecimal? = null,
    /**
     * Children reliefs only, for the first parent (L1 "no"): the part of the relief this return cannot use because the base ran
     * out ([claimed] within its cap minus [allowed]); the other parent may use it in their own return (чл. 22в, ал. 4; чл. 22г,
     * ал. 4). Left out when nothing is left.
     */
    @get:JsonInclude(JsonInclude.Include.NON_NULL)
    @get:JsonSerialize(using = MoneySerializer::class)
    val remainder: BigDecimal? = null,
)

data class Discount(
    val eligible: Boolean,
    @get:JsonSerialize(using = MoneySerializer::class) val amount: BigDecimal,
    /** Form Part IV row 11: the amount to pay minus the discount (0 when nothing is to pay); not yet cut to whole units. */
    @get:JsonSerialize(using = MoneySerializer::class) val toPayAfter: BigDecimal,
)

data class TaxResult(
    /** The rate in percent as text, for example "10". */
    val rate: String,
    @get:JsonSerialize(using = MoneySerializer::class) val due: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val withheld: BigDecimal,
    /** Form Part IV row 8: advance tax the person paid themselves (чл. 67, form 4001); never tax a payer withheld (row 6). */
    @get:JsonSerialize(using = MoneySerializer::class) val advancePaid: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val credits: BigDecimal,
    /** Form Part IV row 7: [due] minus [credits] minus [withheld]; below 0 when more was deducted than the tax. */
    @get:JsonSerialize(using = MoneySerializer::class) val afterDeductions: BigDecimal,
    /** Row 7 minus [advancePaid] (row 8). Below 0 a refund (row 12), above 0 to pay (row 9). */
    @get:JsonSerialize(using = MoneySerializer::class) val result: BigDecimal,
    val discount: Discount,
)

/** A document attached to the return besides the appendices (form 2001 Part III rows 14 to 16): its id, Part III row and title. */
data class AttachmentRef(
    val id: String,
    val partIIIRow: String,
    val title: Text,
)

/**
 * What the engine knows of the checkboxes of Part I. [selfInsured] is т. 9: the person pays their own social
 * security (answer F3). т. 10 (insured under чл. 40, ал. 5 ЗЗО) is not asked by the questionnaire, so it is not here.
 */
data class PartI(
    val selfInsured: Boolean,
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
    /** SHA-256 of the rule pack files the result was computed with (H02). */
    val packChecksum: String? = null,
    val incomes: List<Income>,
    /** Sales reported in appendix 5 (H18), taxed or exempt. */
    val transfers: List<Transfer>,
    /** Appendix 5 Table 2 (shares, funds, currency, crypto); null when no taxed lot was sold. */
    val securities: SecuritiesTable? = null,
    @get:JsonSerialize(using = MoneySerializer::class) val totalBase: BigDecimal,
    val reliefs: List<Relief>,
    /**
     * Form Part IV row 2 and Appendix 10 Part VIII: the total the reliefs take off [totalBase], the part the employer
     * already applied included, the cashless credit (a credit against the tax, row 5) excluded. Equals
     * [totalBase] minus [taxableBase].
     */
    @get:JsonSerialize(using = MoneySerializer::class) val totalReliefs: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val taxableBase: BigDecimal,
    val tax: TaxResult,
    /** Self-insured equalisation (H16); null when the person is not self-insured or it could not be computed. */
    val equalisation: Equalisation?,
    val partI: PartI,
    val formRows: List<FormRow>,
    /** Appendices of the form that have at least one non-zero row (form Part III), such as "1" or "4". */
    val appendices: List<String>,
    /** Form Part III rows 14.1, 15 and 16: образец 2004, the declarations of forms 2005 and 2006, when each belongs to the return. */
    val attachments: List<AttachmentRef>,
    val steps: List<Step>,
    val issues: List<Issue>,
    val verify: List<String>,
)
