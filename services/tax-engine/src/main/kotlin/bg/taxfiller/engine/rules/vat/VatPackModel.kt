package bg.taxfiller.engine.rules.vat

import bg.taxfiller.engine.model.PackNote
import bg.taxfiller.engine.model.VatCapacity
import bg.taxfiller.engine.model.VatCredit
import bg.taxfiller.engine.model.VatDocumentKind
import bg.taxfiller.engine.model.VatLedgerName
import bg.taxfiller.engine.model.VatSeverity
import bg.taxfiller.engine.model.VatSide
import bg.taxfiller.jurisdiction.LocalText
import com.fasterxml.jackson.annotation.JsonProperty
import java.math.BigDecimal

/** Amounts of months before the pack's first one: [currency] until [until]; files are read back to [firstPeriod]. */
data class VatEarlierPeriods(
    val until: String,
    val currency: String,
    val firstPeriod: String,
    val verify: Boolean = true,
)

data class VatRateDef(
    val rate: BigDecimal,
    val name: LocalText,
    val legalRef: String,
)

/** How far a printed tax may be from base x rate: for one document, and for a row that sums many. */
data class VatTolerance(
    val document: BigDecimal,
    val summary: BigDecimal,
)

/** Days for issuing a document after the tax event. */
data class VatIssueDays(
    val invoice: Long,
    val protocol: Long,
)

data class VatPartnerIds(
    val anonymous: String,
    val homePrefix: String,
    val homePattern: Regex,
    val invoiceNumberPattern: Regex,
)

data class VatMemberState(
    val country: String,
    val prefix: String,
)

/** A VIES prefix that is not a member state's, with its months and whether it may stand beside services. */
data class VatOtherPrefix(
    val prefix: String,
    val from: String? = null,
    val until: String? = null,
    val services: Boolean = true,
)

/** A kind of registration; a reduced one names the only sales columns it fills and may leave the purchase ledger out. */
data class VatRegistrationKind(
    val code: String,
    val name: LocalText,
    val legalRef: String,
    val credit: Boolean,
    val salesColumns: List<String>? = null,
    val purchasesOptional: Boolean = false,
)

enum class VatDocumentRole { INVOICE, CUSTOMS, PROTOCOL, CASH, SUMMARY, CALL_OFF, OTHER }

/** A document type of the ledgers: where it may stand, where it counts, and the [sign] its amounts should have. */
data class VatDocumentTypeDef(
    val code: String,
    val name: LocalText,
    val ledgers: List<VatLedgerName>,
    val returnLedgers: List<VatLedgerName>,
    val role: VatDocumentRole,
    val sign: Int? = null,
    /** The total base is filled without its parts (types 04 and 95). */
    val freeTotal: Boolean = false,
    val until: String? = null,
    val verify: Boolean = false,
)

data class VatOperationKindDef(
    val code: String,
    val name: LocalText,
    val ledgers: List<VatLedgerName>,
    val callOff: Boolean = false,
    /** The subject holds only the replaced or wrong VAT number (kinds 43 and 46). */
    val noSubjectText: Boolean = false,
    val until: String? = null,
    val verify: Boolean = false,
)

data class VatCodeDef(
    val code: String,
    val name: LocalText,
    val verify: Boolean = false,
)

/** An unconfirmed rule; shown with a month that uses its [cell] or [documentType], or always when neither is named. */
data class VatVerifyNote(
    val key: String,
    val cell: String? = null,
    val documentType: String? = null,
    val text: LocalText,
)

/** `vat.yaml`. */
data class VatMain(
    val schemaVersion: Int,
    val currency: String,
    val firstPeriod: String,
    val lastPeriod: String,
    val earlier: VatEarlierPeriods,
    val standardRate: BigDecimal,
    val rates: List<VatRateDef>,
    val tolerance: VatTolerance,
    val creditMonths: Long,
    val issueDays: VatIssueDays,
    val partnerIds: VatPartnerIds,
    val memberStates: List<VatMemberState>,
    val otherPrefixes: List<VatOtherPrefix>,
    val registrationKinds: List<VatRegistrationKind>,
    val documentTypes: List<VatDocumentTypeDef>,
    val operationKinds: List<VatOperationKindDef>,
    val expenseKinds: List<VatCodeDef>,
    val noVatReasons: List<VatCodeDef>,
    val verify: List<VatVerifyNote>,
    val notChecked: List<PackNote>,
)

data class VatColumnDef(
    val column: String,
    val field: String,
    val name: LocalText,
    val amount: Boolean = false,
    val cell: String? = null,
    val inTotalOf: String? = null,
    val verify: Boolean = false,
)

/** A tax column lies between [from] and [to] percent of the sum of its [bases]; not checked for a row of [exceptKinds] (column 8а). */
data class VatRateCheck(
    val tax: String,
    val bases: List<String>,
    val from: BigDecimal,
    val to: BigDecimal,
    val exceptKinds: List<String> = emptyList(),
)

/** One ledger of `vat-ledgers.yaml`. */
data class VatLedgerDef(
    val columns: List<VatColumnDef>,
    val rateChecks: List<VatRateCheck>,
) {
    val amountColumns: List<String> = columns.filter { it.amount }.map { it.column }

    /** Total column to the columns it adds up. */
    val totals: Map<String, List<String>> =
        columns.filter { it.inTotalOf != null }.groupBy({ it.inTotalOf!! }, { it.column })
}

/** `vat-ledgers.yaml`. */
data class VatLedgersDef(
    @param:JsonProperty("SALES") val sales: VatLedgerDef,
    @param:JsonProperty("PURCHASES") val purchases: VatLedgerDef,
)

enum class VatCellRole { COEFFICIENT, TO_PAY, TO_RECOVER, COVERED, PAID, REFUND }

enum class VatOnly { POSITIVE, NEGATIVE }

/** One term of a cell: a [column] of a [ledger], or another [cell]. */
data class VatTerm(
    val ledger: VatLedgerName? = null,
    val column: String? = null,
    val cell: String? = null,
    val sign: Int = 1,
    val factor: String? = null,
)

/**
 * A cell of the return. [afterDeduction]: the refund cell that takes what is left of a credit after its last month. [yearAdjustment]: the
 * cell of the yearly recalculation of the partial credit.
 */
data class VatCellDef(
    val cell: String,
    val field: String,
    val name: LocalText,
    val explanation: LocalText,
    val sum: List<VatTerm>? = null,
    val only: VatOnly? = null,
    val role: VatCellRole? = null,
    val until: String? = null,
    val afterDeduction: Boolean = false,
    val yearAdjustment: Boolean = false,
    val verify: Boolean = false,
) {
    /** Entered by a person (or the coefficient), not a sum. */
    val entered: Boolean get() = sum == null
}

/** Which sales column fills which column of the VIES declaration. */
data class VatViesDef(
    val goods: String,
    val triangular: String,
    val services: String,
    val legalRef: String,
)

/** `vat-return.yaml`. [creditPeriods]: in how many of the next returns VAT to recover may be deducted. */
data class VatReturnDef(
    val creditPeriods: Int,
    val cells: List<VatCellDef>,
    val vies: VatViesDef,
)

enum class VatFieldType { TEXT, NUMBER, AMOUNT, DATE, PERIOD, PERIOD_SLASH }

data class VatFieldDef(
    val field: String,
    val length: Int,
    val type: VatFieldType,
    val value: String,
    val required: Boolean = false,
    /** A longer text is cut at the end, with a warning; without it a longer value blocks the file. */
    val cut: Boolean = false,
)

data class VatRecordDef(
    val record: String,
    val length: Int,
    val fields: List<VatFieldDef>,
)

enum class VatFileContent { RETURN, SALES, PURCHASES, VIES }

data class VatFileDef(
    val name: String,
    val content: VatFileContent,
    val records: List<VatRecordDef>,
)

/** `vat-files.yaml`. */
data class VatFilesDef(
    val charset: String,
    val files: List<VatFileDef>,
    val capacities: Map<VatCapacity, String>,
)

data class VatRuleDef(
    val code: String,
    val severity: VatSeverity,
    val text: LocalText,
    val legalRef: String? = null,
)

/** `vat-findings.yaml`. */
data class VatRulesDef(
    val rules: List<VatRuleDef>,
)

enum class VatPartnerPlace { DOMESTIC, EU, THIRD, UNKNOWN }

enum class VatAmountSource { BASE, VAT, COMPUTED_VAT }

/** When a posting rule applies; a field left out does not matter. The words `none`, `zero` and `taxed` are in the file's head. */
data class VatPostingCondition(
    val side: VatSide? = null,
    val kinds: List<VatDocumentKind>? = null,
    val partner: List<VatPartnerPlace>? = null,
    val rate: String? = null,
    val supply: String? = null,
    val reasons: List<String>? = null,
    val vatNumber: Boolean? = null,
    val privateUse: Boolean? = null,
    val operationKind: List<String>? = null,
)

/**
 * One row a rule gives: [amounts] by column, or for a purchase the columns of the chosen credit with the tax from [credit].
 * [received]: the supplier's document beside our protocol, with its own type, number and date.
 */
data class VatPostingRowDef(
    val ledger: VatLedgerName,
    val amounts: Map<String, VatAmountSource> = emptyMap(),
    val credit: VatAmountSource? = null,
    val operationKind: Boolean = false,
    val received: Boolean = false,
)

enum class VatPostingPeriod { DOCUMENT, INTRA_COMMUNITY }

data class VatPostingRule(
    val key: String,
    @get:JsonProperty("when")
    @param:JsonProperty("when")
    val condition: VatPostingCondition,
    val type: String,
    val rows: List<VatPostingRowDef>,
    val legalRef: String,
    val reason: LocalText,
    val period: VatPostingPeriod = VatPostingPeriod.DOCUMENT,
    val protocol: Boolean = false,
    val person: List<String> = emptyList(),
    val verify: Boolean = true,
)

data class VatUndecided(
    @get:JsonProperty("when")
    @param:JsonProperty("when")
    val condition: VatPostingCondition,
    val person: String,
)

/** The purchase columns of one credit decision: [base] and [tax] apart, or both [together] in one column. */
data class VatCreditColumns(
    val base: String? = null,
    val tax: String? = null,
    val together: String? = null,
)

/** `vat-postings.yaml`. */
data class VatPostingsDef(
    val kinds: Map<VatDocumentKind, String>,
    val negativeKinds: List<VatDocumentKind>,
    val summaryKinds: List<VatDocumentKind>,
    val credit: Map<VatCredit, VatCreditColumns>,
    val rules: List<VatPostingRule>,
    val undecided: List<VatUndecided>,
    val personReasons: Map<String, LocalText>,
)
