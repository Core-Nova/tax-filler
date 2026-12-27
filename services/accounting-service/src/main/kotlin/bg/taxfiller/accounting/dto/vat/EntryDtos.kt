package bg.taxfiller.accounting.dto.vat

import bg.taxfiller.accounting.model.vat.BulkResult
import bg.taxfiller.accounting.model.vat.EngineNote
import bg.taxfiller.accounting.model.vat.EntrySource
import bg.taxfiller.accounting.model.vat.Ledger
import bg.taxfiller.accounting.model.vat.PostingLine
import bg.taxfiller.accounting.model.vat.PostingPartner
import bg.taxfiller.accounting.model.vat.ProposedRow
import bg.taxfiller.records.RecordEnvelope
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.NotEmpty
import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Positive
import jakarta.validation.constraints.Size
import java.math.BigDecimal
import java.time.LocalDate
import java.util.UUID

/** A code of tax-engine's contract, passed on as it is. */
private const val ENGINE_CODE = "^[A-Z][A-Z_]{1,39}$"

/** `VatEntryData`: one document in a VAT ledger. */
data class VatEntryData(
    val periodId: UUID,
    val entityId: UUID,
    val clientId: UUID,
    val ledger: Ledger,
    val documentType: String,
    val documentNumber: String,
    val documentDate: LocalDate?,
    val taxEventDate: LocalDate?,
    val branch: Int?,
    val partnerId: String?,
    val partnerName: String?,
    val subject: String?,
    val operationKind: String?,
    val expenseKind: String?,
    val amounts: Map<String, BigDecimal>,
    val acceptDuplicate: Boolean,
    val duplicates: Int,
    val source: EntrySource,
    val documentId: UUID?,
    val documentVersion: Int?,
    val importId: UUID?,
    val needsPerson: List<String>,
    val orderNo: Int?,
    val createdBy: String,
)

/** `VatEntryCreate`: an entry typed by a person, on its own or for a confirmed document. */
data class VatEntryCreate(
    @field:NotNull val periodId: UUID? = null,
    @field:NotNull val ledger: Ledger? = null,
    @field:NotBlank val documentType: String? = null,
    val documentNumber: String? = null,
    val documentDate: LocalDate? = null,
    val taxEventDate: LocalDate? = null,
    val branch: Int? = null,
    val partnerId: String? = null,
    val partnerName: String? = null,
    val subject: String? = null,
    val operationKind: String? = null,
    val expenseKind: String? = null,
    val amounts: Map<String, BigDecimal>? = null,
    val acceptDuplicate: Boolean? = null,
    val documentId: UUID? = null,
    @field:Positive val documentVersion: Int? = null,
)

/** The query of the entry list. */
data class VatEntryListParams(
    val client: UUID? = null,
    val entity: UUID? = null,
    val period: UUID? = null,
    val ledger: String? = null,
    val status: String? = null,
    val source: String? = null,
    val q: String? = null,
    val duplicates: Boolean = false,
    val limit: Int? = null,
    val cursor: String? = null,
)

/** `VatBulkRequest`: one action (`mark_ready`, `exclude`, `mark_draft`) for many entries of a month. */
data class VatBulkRequest(
    @field:NotBlank val action: String? = null,
    @field:NotEmpty val ids: List<UUID>? = null,
)

/** `VatBulkResult`: how it ended for each entry. */
data class VatBulkAnswer(
    val done: Int,
    val failed: Int,
    val results: List<BulkResult>,
)

/** `VatPostingRequest`: a confirmed firm document and its facts, in tax-engine's codes. */
data class VatPostingBody(
    @field:NotNull val documentId: UUID? = null,
    @field:NotNull @field:Positive val documentVersion: Int? = null,
    @field:NotNull @field:Pattern(regexp = ENGINE_CODE) val kind: String? = null,
    @field:NotNull @field:Pattern(regexp = ENGINE_CODE) val side: String? = null,
    @field:NotBlank @field:Size(max = 40) val documentNumber: String? = null,
    @field:NotNull val documentDate: LocalDate? = null,
    val taxEventDate: LocalDate? = null,
    @field:NotNull val partner: PostingPartner? = null,
    @field:Size(max = 200) val subject: String? = null,
    @field:Pattern(regexp = ENGINE_CODE) val supply: String? = null,
    val privateUse: Boolean? = null,
    @field:Size(max = 40) val operationKind: String? = null,
    @field:Pattern(regexp = ENGINE_CODE) val credit: String? = null,
    @field:Size(max = 40) val expenseKind: String? = null,
    @field:NotEmpty @field:Size(max = 200) val lines: List<PostingLine>? = null,
    @field:Size(max = 40) val protocolNumber: String? = null,
    val protocolDate: LocalDate? = null,
    val dryRun: Boolean? = null,
)

/** `VatPostedDocument`: the proposal, and the drafts made from it (none in a dry run). */
data class VatPostedDocument(
    val currency: String,
    val packVersion: String,
    val rows: List<ProposedRow>,
    val protocolRequired: Boolean,
    val needsPerson: Boolean,
    val personReasons: List<EngineNote>,
    val entries: List<RecordEnvelope<VatEntryData>>,
)
