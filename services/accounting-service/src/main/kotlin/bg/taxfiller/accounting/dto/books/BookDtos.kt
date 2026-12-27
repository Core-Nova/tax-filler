package bg.taxfiller.accounting.dto.books

import bg.taxfiller.accounting.model.BgEn
import bg.taxfiller.accounting.model.EngineNote
import bg.taxfiller.accounting.model.books.AccountRole
import bg.taxfiller.accounting.model.books.AccountTag
import bg.taxfiller.accounting.model.books.AccountType
import bg.taxfiller.accounting.model.books.AccountingPlan
import bg.taxfiller.accounting.model.books.Disposal
import bg.taxfiller.accounting.model.books.EntryDocument
import bg.taxfiller.accounting.model.books.JournalLine
import bg.taxfiller.accounting.model.books.RuleLine
import bg.taxfiller.accounting.model.books.TaxPlan
import bg.taxfiller.records.RecordEnvelope
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.NotNull
import java.math.BigDecimal
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** `BookAccountData`: one account of a company's chart. */
data class BookAccountData(
    val entityId: UUID,
    val clientId: UUID,
    val code: String,
    val name: String,
    val nameEn: String?,
    val type: AccountType,
    val role: AccountRole?,
    val taxTag: AccountTag?,
    val currency: String?,
    val parentCode: String?,
    val verify: Boolean,
    val origin: String,
)

/** `ChartStart`: the company whose chart starts from the neutral list. */
data class ChartStart(
    @field:NotNull val entityId: UUID? = null,
)

/** `ChartStarted`: how many accounts were added. */
data class ChartStarted(
    val added: Int,
)

/** `EntryOriginData`: what an entry was made from, by which rule and why, as texts. */
data class EntryOriginData(
    val ref: String,
    val rule: String?,
    val ruleName: BgEn?,
    val reasons: List<EngineNote>,
)

/** `JournalEntryData`: one entry with its lines. */
data class JournalEntryData(
    val entityId: UUID,
    val clientId: UUID,
    val entryDate: LocalDate,
    val description: String,
    val document: EntryDocument?,
    val source: String,
    val origin: EntryOriginData?,
    val currency: String,
    val number: Int?,
    val total: BigDecimal,
    val lines: List<JournalLine>,
    val reversalOf: UUID?,
    val reversedBy: UUID?,
    val createdBy: String,
    val postedBy: String?,
    val postedAt: Instant?,
)

/** `EntryReversal`: why an entry is taken back, and the day of the new one (the entry's own when left out). */
data class EntryReversal(
    @field:NotBlank val reason: String? = null,
    val date: LocalDate? = null,
)

/** The filters of the journal beside those every list has. */
data class JournalListParams(
    val source: String? = null,
    val account: UUID? = null,
    val from: String? = null,
    val to: String? = null,
    val q: String? = null,
)

/** The filters of the chart beside those every list has. */
data class AccountListParams(
    val type: String? = null,
    val role: String? = null,
    val q: String? = null,
)

/** `SkippedRecordData`: a record no draft was made of, and why. */
data class SkippedRecordData(
    val ref: String,
    val reason: EngineNote,
)

/** `BookProposalResult`. */
data class BookProposalResult(
    val entries: List<RecordEnvelope<JournalEntryData>>,
    val skipped: List<SkippedRecordData>,
)

/** `PostingRuleData`: a rule as it holds for one company; [accounts] are the ones its lines take now. */
data class PostingRuleData(
    val key: String,
    val source: String,
    val selector: String?,
    val optional: Boolean,
    val verify: Boolean,
    val name: BgEn,
    val description: BgEn,
    val lines: List<RuleLine>,
    val enabled: Boolean,
    val version: Int,
    val accounts: Map<String, String>,
)

/** `PostingRuleList`. */
data class PostingRuleList(
    val items: List<PostingRuleData>,
)

/** `PostingRuleChange`: the company's own accounts by line key; what is left out is the rule's own. */
data class PostingRuleChange(
    @field:NotNull val entityId: UUID? = null,
    @field:NotNull val version: Int? = null,
    val enabled: Boolean = true,
    val accounts: Map<String, String> = emptyMap(),
)

/** `FixedAssetData`: an asset with its two plans. */
data class FixedAssetData(
    val entityId: UUID,
    val clientId: UUID,
    val inventoryNumber: String,
    val name: String,
    val acquiredOn: LocalDate,
    val inUseFrom: LocalDate?,
    val cost: BigDecimal,
    val assetAccountId: UUID,
    val depreciationAccountId: UUID,
    val expenseAccountId: UUID,
    val accounting: AccountingPlan?,
    val tax: TaxPlan?,
    val depreciatedBefore: BigDecimal,
    val document: EntryDocument?,
    val disposal: Disposal?,
)
