package bg.taxfiller.engine.model

import com.fasterxml.jackson.databind.annotation.JsonDeserialize
import com.fasterxml.jackson.databind.annotation.JsonSerialize
import java.math.BigDecimal
import java.time.LocalDate

/** The two VAT ledgers (дневник за продажбите, дневник за покупките). */
enum class VatLedgerName { SALES, PURCHASES }

/**
 * One row of a ledger (TX10). [amounts] by printed column. [ref] is the caller's id of the row, returned in findings.
 * [taxEventDate] and [expenseKind] serve checks only and are not in the files. Names and identifiers can be personal data.
 */
data class VatLedgerRow(
    val number: Int,
    val ref: String? = null,
    val branch: Int? = null,
    val documentType: String,
    val documentNumber: String,
    val documentDate: LocalDate?,
    val partnerId: String? = null,
    val partnerName: String? = null,
    val subject: String? = null,
    val operationKind: String? = null,
    @param:JsonDeserialize(contentUsing = DecimalTextDeserializer::class)
    @get:JsonSerialize(contentUsing = MoneySerializer::class)
    val amounts: Map<String, BigDecimal> = emptyMap(),
    val taxEventDate: LocalDate? = null,
    val expenseKind: String? = null,
) {
    /** The amount of [column], 0.00 when the row does not have it. */
    fun amount(column: String): BigDecimal = amounts[column] ?: ZERO

    override fun toString(): String = "VatLedgerRow(number=$number, documentType=$documentType)"

    private companion object {
        val ZERO: BigDecimal = BigDecimal.ZERO.setScale(Amounts.SCALE)
    }
}

/** In which capacity a person files. */
enum class VatCapacity { AUTHORISED, REPRESENTATIVE }

/** The person who files (personal data: never logged, [toString] says nothing). */
data class VatDeclarant(
    val name: String,
    val identifier: String? = null,
    val capacity: VatCapacity? = null,
    val town: String? = null,
    val postCode: String? = null,
    val address: String? = null,
) {
    override fun toString(): String = "VatDeclarant"
}

/** A branch of the registered person; the head office is 0. */
data class VatBranch(
    val number: Int,
    val name: String? = null,
)

/** The registered person a month is for. [registrationKind] is a code of the pack; null means the full registration. */
data class VatRegistrant(
    val vatNumber: String,
    val identifier: String? = null,
    val name: String,
    val address: String? = null,
    val declarant: VatDeclarant? = null,
    val branches: List<VatBranch> = emptyList(),
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val coefficient: BigDecimal? = null,
    val registrationKind: String? = null,
    val registeredFrom: LocalDate? = null,
    val registeredTo: LocalDate? = null,
    val cashAccounting: Boolean = false,
) {
    override fun toString(): String = "VatRegistrant"
}

/** One line of the VIES declaration: a partner's goods, triangular supplies and services of the month. */
data class VatViesRow(
    val number: Int,
    val partnerVatNumber: String,
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val goods: BigDecimal,
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val triangular: BigDecimal,
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val services: BigDecimal,
    /** `YYYY-MM`, only when other than the declared month. */
    val period: String? = null,
) {
    override fun toString(): String = "VatViesRow(number=$number)"
}

/** One movement of call-off stock (section Г of the VIES declaration). */
data class VatCallOffRow(
    val number: Int,
    val partnerVatNumber: String,
    val operation: Int,
    val replacedVatNumber: String? = null,
    val period: String? = null,
) {
    override fun toString(): String = "VatCallOffRow(number=$number)"
}

/** VAT to recover that is still open: [amount] of the return of [period] (`YYYY-MM`). */
data class VatOpenCredit(
    val period: String,
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val amount: BigDecimal,
)

/**
 * What a person chooses: the open credit of earlier months and the cells entered by hand. [openCredits] says from which months it is and
 * then counts instead of [carriedCredit]: a credit is deducted in the next two returns only.
 */
data class VatReturnOptions(
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val carriedCredit: BigDecimal = BigDecimal.ZERO.setScale(Amounts.SCALE),
    val openCredits: List<VatOpenCredit> = emptyList(),
    @param:JsonDeserialize(contentUsing = DecimalTextDeserializer::class)
    @get:JsonSerialize(contentUsing = MoneySerializer::class)
    val enteredCells: Map<String, BigDecimal> = emptyMap(),
    val alreadyFiled: Boolean = false,
)

/** A document of an earlier month, for the checks on duplicates and on the own number series. */
data class VatEarlierDocument(
    val ledger: VatLedgerName,
    val documentType: String,
    val documentNumber: String,
    val partnerId: String? = null,
) {
    override fun toString(): String = "VatEarlierDocument"
}

/** Everything one month needs (TX10). Stateless: nothing of it is stored or logged. [asOf] is the caller's today. */
data class VatReturnInput(
    val period: String,
    val asOf: LocalDate? = null,
    val registrant: VatRegistrant,
    val sales: List<VatLedgerRow> = emptyList(),
    val purchases: List<VatLedgerRow> = emptyList(),
    /** Null: derived from the sales ledger. */
    val vies: List<VatViesRow>? = null,
    val callOff: List<VatCallOffRow> = emptyList(),
    val options: VatReturnOptions = VatReturnOptions(),
    val earlierDocuments: List<VatEarlierDocument> = emptyList(),
) {
    /** The rows of [ledger]. */
    fun rows(ledger: VatLedgerName): List<VatLedgerRow> = if (ledger == VatLedgerName.SALES) sales else purchases

    override fun toString(): String = "VatReturnInput(period=$period)"
}

/** One of the four files, made by any program. */
data class VatSourceFile(
    val name: String,
    val contentBase64: String,
) {
    override fun toString(): String = "VatSourceFile"
}

data class VatReadRequest(
    val files: List<VatSourceFile>,
)
