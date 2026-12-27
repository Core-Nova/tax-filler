package bg.taxfiller.accounting.mapper.books

import bg.taxfiller.accounting.dto.books.BookAccountData
import bg.taxfiller.accounting.dto.books.BookProposalResult
import bg.taxfiller.accounting.dto.books.EntryOriginData
import bg.taxfiller.accounting.dto.books.FixedAssetData
import bg.taxfiller.accounting.dto.books.JournalEntryData
import bg.taxfiller.accounting.dto.books.PostingRuleData
import bg.taxfiller.accounting.dto.books.PostingRuleList
import bg.taxfiller.accounting.dto.books.SkippedRecordData
import bg.taxfiller.accounting.mapper.RequestMapper
import bg.taxfiller.accounting.mapper.TypedPatch
import bg.taxfiller.accounting.model.RecordView
import bg.taxfiller.accounting.model.ValidationFailedException
import bg.taxfiller.accounting.model.books.BookAccount
import bg.taxfiller.accounting.model.books.BookTexts
import bg.taxfiller.accounting.model.books.EffectiveRule
import bg.taxfiller.accounting.model.books.EntryOrigin
import bg.taxfiller.accounting.model.books.FixedAsset
import bg.taxfiller.accounting.model.books.JournalEntry
import bg.taxfiller.accounting.model.books.PostingRules
import bg.taxfiller.accounting.model.books.ProposalResult
import bg.taxfiller.records.RecordEnvelope
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import java.util.UUID

/** Accounts, journal entries, rules and assets, model and wire; codes get their texts here. */
class BookDtoMapper(
    private val requests: RequestMapper,
    private val json: ObjectMapper,
    private val texts: BookTexts,
    private val rules: PostingRules,
) {
    /** The fields of a new record; 400 naming the first that is missing or of the wrong shape. */
    fun <T : Any> read(
        type: Class<T>,
        body: JsonNode,
    ): T = TypedPatch(json, type).read(body)

    fun entityOf(body: JsonNode): UUID =
        body.path("entityId").textValue()?.let { runCatching { UUID.fromString(it) }.getOrNull() }
            ?: throw ValidationFailedException("entityId", "required")

    fun account(view: RecordView<BookAccount>): RecordEnvelope<BookAccountData> {
        val record = view.record
        val account = record.data
        return requests.envelope(
            view,
            BookAccountData(
                entityId = record.entityId,
                clientId = record.clientId,
                code = account.code,
                name = account.name,
                nameEn = account.nameEn,
                type = account.type,
                role = account.role,
                taxTag = account.taxTag,
                currency = account.currency,
                parentCode = account.parentCode,
                verify = account.verify,
                origin = account.origin,
            ),
        )
    }

    fun entry(view: RecordView<JournalEntry>): RecordEnvelope<JournalEntryData> {
        val record = view.record
        val header = record.data.header
        return requests.envelope(
            view,
            JournalEntryData(
                entityId = record.entityId,
                clientId = record.clientId,
                entryDate = header.entryDate,
                description = header.description,
                document = header.document,
                source = header.source,
                origin = header.origin?.let(::origin),
                currency = header.currency,
                number = header.number,
                total = record.data.total,
                lines = record.data.lines,
                reversalOf = header.reversalOf,
                reversedBy = record.data.reversedBy,
                createdBy = header.createdBy,
                postedBy = header.postedBy,
                postedAt = header.postedAt,
            ),
        )
    }

    private fun origin(origin: EntryOrigin) =
        EntryOriginData(origin.ref, origin.rule, origin.rule?.let { rules.rule(it)?.name }, origin.reasons.map(texts::reason))

    fun proposals(result: ProposalResult): BookProposalResult =
        BookProposalResult(result.entries.map(::entry), result.skipped.map { SkippedRecordData(it.ref, texts.skipped(it.reason)) })

    fun rules(list: List<EffectiveRule>): PostingRuleList = PostingRuleList(list.map(::rule))

    fun rule(rule: EffectiveRule): PostingRuleData =
        with(rule.rule) {
            PostingRuleData(
                key = key,
                source = source,
                selector = selector,
                optional = optional,
                verify = verify,
                name = name,
                description = description,
                lines = lines,
                enabled = rule.enabled,
                version = rule.override?.version ?: 0,
                accounts = lines.mapNotNull { line -> rule.accountOf(line)?.let { line.key to it } }.toMap(),
            )
        }

    fun asset(view: RecordView<FixedAsset>): RecordEnvelope<FixedAssetData> {
        val record = view.record
        val asset = record.data
        return requests.envelope(
            view,
            FixedAssetData(
                entityId = record.entityId,
                clientId = record.clientId,
                inventoryNumber = asset.inventoryNumber,
                name = asset.name,
                acquiredOn = asset.acquiredOn,
                inUseFrom = asset.inUseFrom,
                cost = asset.cost,
                assetAccountId = asset.assetAccountId,
                depreciationAccountId = asset.depreciationAccountId,
                expenseAccountId = asset.expenseAccountId,
                accounting = asset.accounting,
                tax = asset.tax,
                depreciatedBefore = asset.depreciatedBefore,
                document = asset.document,
                disposal = asset.disposal,
            ),
        )
    }
}
