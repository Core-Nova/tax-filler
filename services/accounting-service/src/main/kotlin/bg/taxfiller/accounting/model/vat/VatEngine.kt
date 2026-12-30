package bg.taxfiller.accounting.model.vat

import bg.taxfiller.accounting.model.BgEn
import bg.taxfiller.accounting.model.EngineNote
import bg.taxfiller.accounting.model.Severity
import java.math.BigDecimal
import java.time.LocalDate
import java.time.YearMonth

/** A ledger row as tax-engine takes it; [ref] is the entry's id, returned in the findings. */
data class LedgerRow(
    val number: Int,
    val ref: String?,
    val fields: EntryFields,
)

/** The registered person of the month, from the accounting profile and practice-service. */
data class Registrant(
    val vatNumber: String,
    val identifier: String?,
    val name: String,
    val address: String?,
    val declarant: Declarant?,
    val branches: List<BranchRef>,
    val coefficient: BigDecimal?,
    val registrationKind: String,
    val registeredFrom: LocalDate,
    val registeredTo: LocalDate?,
    val cashAccounting: Boolean,
)

data class BranchRef(
    val number: Int,
    val name: String?,
)

/** The person who files (personal data: never logged, never in an event). */
data class Declarant(
    val name: String,
    val identifier: String?,
    val capacity: String,
    val town: String?,
    val postCode: String?,
    val address: String?,
) {
    /** Keeps the person out of any log line that prints the object. */
    override fun toString(): String = "Declarant(capacity=$capacity)"
}

/** A document of an earlier month, for the checks on duplicates and on the own number series. */
data class EarlierDocument(
    val ledger: Ledger,
    val documentType: String,
    val documentNumber: String,
    val partnerId: String?,
)

/** Everything one month's return is computed from. */
data class ReturnRequest(
    val month: YearMonth,
    val today: LocalDate,
    val registrant: Registrant,
    val rows: List<LedgerRow>,
    val carriedCredit: BigDecimal,
    /** The carried credit by month; empty when nobody said where it is from. */
    val openCredits: List<OpenCredit>,
    val enteredCells: Map<String, BigDecimal>,
    val alreadyFiled: Boolean,
    val earlierDocuments: List<EarlierDocument>,
)

/** One rule of the pack the month breaks; codes and places only, never a name or an amount. */
data class Finding(
    val code: String,
    val severity: Severity,
    val ledger: String?,
    val row: Int?,
    val entryId: String?,
    val column: String?,
    val cell: String?,
    val file: String?,
    val text: BgEn,
    val legalRef: String?,
)

data class ReturnCell(
    val cell: String,
    val name: BgEn,
    val amount: BigDecimal,
    val entered: Boolean,
    val explanation: BgEn,
    val verify: Boolean,
)

data class LedgerTotals(
    val rows: Int,
    val columns: Map<String, BigDecimal>,
)

/** One line of the VIES declaration. */
data class ViesLine(
    val number: Int,
    val partnerVatNumber: String,
    val goods: BigDecimal,
    val triangular: BigDecimal,
    val services: BigDecimal,
)

/** VAT to recover of [month]'s return that is still open: tax-engine deducts it in the next two months only. */
data class OpenCredit(
    val month: YearMonth,
    val amount: BigDecimal,
)

/** How the month ends: what is paid, asked back or carried on; [openCredits] says from which months the rest is. */
data class ReturnOutcome(
    val outcome: String,
    val payable: BigDecimal,
    val refundRequested: BigDecimal,
    val carriedBefore: BigDecimal,
    val carriedAfter: BigDecimal,
    val openCredits: List<OpenCredit> = emptyList(),
)

/** The return as tax-engine computed it. */
data class ComputedReturn(
    val currency: String,
    val packVersion: String,
    val packChecksum: String,
    val blocked: Boolean,
    val cells: List<ReturnCell>,
    val sales: LedgerTotals,
    val purchases: LedgerTotals,
    val viesRequired: Boolean,
    val vies: List<ViesLine>,
    val outcome: ReturnOutcome,
    val findings: List<Finding>,
    val verify: List<EngineNote>,
    val notChecked: List<EngineNote>,
)

/** One file for the tax authority. */
class ReturnFile(
    val name: String,
    val records: Int,
    val sha256: String,
    val content: ByteArray,
)

data class ReturnFiles(
    val packVersion: String,
    val packChecksum: String,
    val files: List<ReturnFile>,
)

/** A file another program made, as it was uploaded. */
data class SourceFile(
    val name: String,
    val contentBase64: String,
)

/** What another program's files hold. */
data class ReadFiles(
    val month: YearMonth?,
    val currency: String,
    val vatNumber: String?,
    val rows: List<LedgerRow>,
    val declaredCells: Map<String, BigDecimal>,
    val findings: List<Finding>,
)

/** The confirmed facts of a document, in tax-engine's codes, for a proposal of its ledger rows. */
data class PostingRequest(
    val kind: String,
    val side: String,
    val documentNumber: String,
    val documentDate: LocalDate,
    val taxEventDate: LocalDate? = null,
    val partner: PostingPartner,
    val subject: String? = null,
    val supply: String? = null,
    val privateUse: Boolean = false,
    val operationKind: String? = null,
    val credit: String? = null,
    val expenseKind: String? = null,
    val lines: List<PostingLine>,
    val protocolNumber: String? = null,
    val protocolDate: LocalDate? = null,
)

data class PostingPartner(
    val country: String? = null,
    val vatNumber: String? = null,
    val identifier: String? = null,
    val name: String? = null,
)

data class PostingLine(
    val rate: String? = null,
    val base: BigDecimal,
    val vat: BigDecimal? = null,
    val noVatReason: String? = null,
)

/** One proposed ledger row with the pack's reasons. */
data class ProposedRow(
    val fields: EntryFields,
    val month: YearMonth?,
    val reasons: List<BgEn>,
    val legalRefs: List<String>,
    val verify: Boolean,
)

/** tax-engine's proposal for a document: never a decision. */
data class PostingProposal(
    val currency: String,
    val packVersion: String,
    val rows: List<ProposedRow>,
    val protocolRequired: Boolean,
    val needsPerson: Boolean,
    val personReasons: List<EngineNote>,
)

/**
 * The VAT rules, owned by tax-engine's rule pack: this service computes nothing itself. Every call may throw
 * `EngineUnavailableException` (503) or `EngineRefusedException` (422 with the engine's code).
 */
interface VatEngine {
    fun compute(request: ReturnRequest): ComputedReturn

    /** The files of the month; `ReturnBlockedException` when a finding blocks filing. */
    fun files(request: ReturnRequest): ReturnFiles

    fun read(
        year: Int,
        files: List<SourceFile>,
    ): ReadFiles

    fun propose(
        year: Int,
        request: PostingRequest,
    ): PostingProposal
}
