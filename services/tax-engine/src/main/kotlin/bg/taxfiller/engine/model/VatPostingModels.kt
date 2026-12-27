package bg.taxfiller.engine.model

import bg.taxfiller.jurisdiction.LocalText
import com.fasterxml.jackson.databind.annotation.JsonDeserialize
import com.fasterxml.jackson.databind.annotation.JsonSerialize
import java.math.BigDecimal
import java.time.LocalDate

enum class VatDocumentKind { INVOICE, DEBIT_NOTE, CREDIT_NOTE, PROTOCOL, CUSTOMS_DECLARATION, SALES_REPORT, OSS_REPORT }

/** Our side of a document. */
enum class VatSide { SELLER, BUYER }

enum class VatSupply { GOODS, SERVICES }

/** The credit decision of a purchase. */
enum class VatCredit { FULL, PARTIAL, NONE }

/** The other party of a document (can be personal data: never logged). */
data class VatPartner(
    val country: String? = null,
    val vatNumber: String? = null,
    val identifier: String? = null,
    val name: String? = null,
) {
    override fun toString(): String = "VatPartner"
}

/** One rate line of a document. [rate] in percent as printed; null when the document shows none. */
data class VatPostingLine(
    val rate: String? = null,
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val base: BigDecimal,
    @param:JsonDeserialize(using = DecimalTextDeserializer::class)
    @get:JsonSerialize(using = MoneySerializer::class)
    val vat: BigDecimal? = null,
    val noVatReason: String? = null,
)

/** One confirmed document (TX10): what the ledgers need to know about it. */
data class VatPostingRequest(
    val kind: VatDocumentKind,
    val side: VatSide,
    val documentNumber: String,
    val documentDate: LocalDate,
    val taxEventDate: LocalDate? = null,
    val partner: VatPartner,
    val subject: String? = null,
    val supply: VatSupply? = null,
    val privateUse: Boolean = false,
    val operationKind: String? = null,
    val credit: VatCredit? = null,
    val expenseKind: String? = null,
    val lines: List<VatPostingLine>,
    val protocolNumber: String? = null,
    val protocolDate: LocalDate? = null,
) {
    override fun toString(): String = "VatPostingRequest(kind=$kind, side=$side)"
}

/** One proposed ledger row with the pack [rules] behind it, their [reasons] and the month it belongs to by its dates. */
data class VatPosting(
    val ledger: VatLedgerName,
    val row: VatLedgerRow,
    val period: String?,
    val rules: List<String>,
    val reasons: List<LocalText>,
    val legalRefs: List<String>,
    val verify: Boolean,
)

/** The rows proposed for one document; a person decides whenever [personReasons] is not empty. */
data class VatProposal(
    val postings: List<VatPosting>,
    val protocolRequired: Boolean,
    val personReasons: List<PackNote>,
)
