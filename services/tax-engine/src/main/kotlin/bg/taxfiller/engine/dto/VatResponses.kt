package bg.taxfiller.engine.dto

import bg.taxfiller.engine.model.MoneySerializer
import bg.taxfiller.engine.model.PackNote
import bg.taxfiller.engine.model.VatCallOffRow
import bg.taxfiller.engine.model.VatCell
import bg.taxfiller.engine.model.VatFinding
import bg.taxfiller.engine.model.VatLedgerName
import bg.taxfiller.engine.model.VatLedgerRow
import bg.taxfiller.engine.model.VatLedgerTotals
import bg.taxfiller.engine.model.VatPosting
import bg.taxfiller.engine.model.VatResult
import bg.taxfiller.engine.model.VatSeverity
import bg.taxfiller.engine.model.VatVies
import bg.taxfiller.engine.model.VatViesRow
import bg.taxfiller.jurisdiction.LocalText
import com.fasterxml.jackson.databind.annotation.JsonSerialize
import java.math.BigDecimal

/** Answer of `POST /v1/{country}/{year}/vat/returns/compute` (contract `VatReturn`). */
data class VatReturnResponse(
    val period: String,
    val currency: String,
    val packVersion: String,
    val packChecksum: String,
    val blocked: Boolean,
    val cells: List<VatCell>,
    val sales: VatLedgerTotals,
    val purchases: VatLedgerTotals,
    val vies: VatVies,
    val result: VatResult,
    val findings: List<VatFinding>,
    val verify: List<PackNote>,
    val notChecked: List<PackNote>,
)

/** One file as the tax authority takes it; [contentBase64] holds its bytes. */
data class VatFileResponse(
    val name: String,
    val records: Int,
    val sizeBytes: Int,
    val sha256: String,
    val contentBase64: String,
) {
    override fun toString(): String = "VatFileResponse(name=$name)"
}

/** Answer of `POST .../vat/returns/files`. */
data class VatFilesResponse(
    val period: String,
    val packVersion: String,
    val packChecksum: String,
    val files: List<VatFileResponse>,
    val findings: List<VatFinding>,
)

/** Answer of `POST .../vat/files/read`. */
data class VatReadResponse(
    val period: String?,
    val currency: String,
    val vatNumber: String?,
    val registrantName: String?,
    val declarantName: String?,
    val sales: List<VatLedgerRow>,
    val purchases: List<VatLedgerRow>,
    val vies: List<VatViesRow>,
    val callOff: List<VatCallOffRow>,
    @get:JsonSerialize(contentUsing = MoneySerializer::class) val declaredCells: Map<String, BigDecimal>,
    val findings: List<VatFinding>,
) {
    override fun toString(): String = "VatReadResponse(period=$period)"
}

/** Answer of `POST .../vat/postings/propose`. */
data class VatProposalResponse(
    val currency: String,
    val packVersion: String,
    val packChecksum: String,
    val postings: List<VatPosting>,
    val protocolRequired: Boolean,
    val needsPerson: Boolean,
    val personReasons: List<PackNote>,
)

data class VatCodeItem(
    val code: String,
    val name: LocalText,
    val verify: Boolean,
)

data class VatColumnItem(
    val column: String,
    val field: String,
    val name: LocalText,
    val amount: Boolean,
    val cell: String?,
    val inTotalOf: String?,
    val verify: Boolean,
)

data class VatDocumentTypeItem(
    val code: String,
    val name: LocalText,
    val ledgers: List<VatLedgerName>,
    val returnLedgers: List<VatLedgerName>,
    val until: String?,
    val verify: Boolean,
)

data class VatOperationKindItem(
    val code: String,
    val name: LocalText,
    val ledgers: List<VatLedgerName>,
    val until: String?,
    val verify: Boolean,
)

data class VatCellItem(
    val cell: String,
    val field: String,
    val name: LocalText,
    val entered: Boolean,
    val explanation: LocalText,
    val verify: Boolean,
)

data class VatRateItem(
    val rate: String,
    val name: LocalText,
    val legalRef: String,
)

data class VatRuleItem(
    val code: String,
    val severity: VatSeverity,
    val text: LocalText,
    val legalRef: String?,
)

/** Answer of `GET .../vat/layout`: the pack's names and codes for the screens. */
data class VatLayoutResponse(
    val taxYear: Int,
    val currency: String,
    val packVersion: String,
    val packChecksum: String,
    val firstPeriod: String,
    val lastPeriod: String,
    val sales: List<VatColumnItem>,
    val purchases: List<VatColumnItem>,
    val documentTypes: List<VatDocumentTypeItem>,
    val operationKinds: List<VatOperationKindItem>,
    val cells: List<VatCellItem>,
    val rates: List<VatRateItem>,
    val registrationKinds: List<VatCodeItem>,
    val expenseKinds: List<VatCodeItem>,
    val noVatReasons: List<VatCodeItem>,
    val rules: List<VatRuleItem>,
    val verify: List<PackNote>,
)
