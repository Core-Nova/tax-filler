package bg.taxfiller.accounting

import bg.taxfiller.accounting.model.BgEn
import bg.taxfiller.accounting.model.EntityDirectory
import bg.taxfiller.accounting.model.EntityFacts
import bg.taxfiller.accounting.model.ReturnBlockedException
import bg.taxfiller.accounting.model.Severity
import bg.taxfiller.accounting.model.books.AssetTaxCap
import bg.taxfiller.accounting.model.books.AssetTaxCaps
import bg.taxfiller.accounting.model.books.AssetTaxRules
import bg.taxfiller.accounting.model.vat.ComputedReturn
import bg.taxfiller.accounting.model.vat.Finding
import bg.taxfiller.accounting.model.vat.Ledger
import bg.taxfiller.accounting.model.vat.LedgerTotals
import bg.taxfiller.accounting.model.vat.OpenCredit
import bg.taxfiller.accounting.model.vat.PostingProposal
import bg.taxfiller.accounting.model.vat.PostingRequest
import bg.taxfiller.accounting.model.vat.ReadFiles
import bg.taxfiller.accounting.model.vat.ReturnCell
import bg.taxfiller.accounting.model.vat.ReturnFile
import bg.taxfiller.accounting.model.vat.ReturnFiles
import bg.taxfiller.accounting.model.vat.ReturnOutcome
import bg.taxfiller.accounting.model.vat.ReturnRequest
import bg.taxfiller.accounting.model.vat.SourceFile
import bg.taxfiller.accounting.model.vat.VatEngine
import java.math.BigDecimal
import java.security.MessageDigest
import java.util.HexFormat
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

/** practice-service's entities as a test set them up. */
class FakeEntities : EntityDirectory {
    private val known = ConcurrentHashMap<UUID, EntityFacts>()

    fun add(
        entityId: String,
        clientId: String,
    ) {
        val id = UUID.fromString(entityId)
        known[id] = EntityFacts(id, UUID.fromString(clientId), "Примерна фирма ООД", "000000000")
    }

    override fun find(entityId: UUID): EntityFacts? = known[entityId]
}

/** The highest tax rates a test sets up, by category; knows none until then. The same for every year asked. */
class FakeAssetTaxCaps : AssetTaxCaps {
    @Volatile var known: Map<String, AssetTaxCap> = emptyMap()

    /** The years of the last question. */
    @Volatile var asked: IntRange? = null

    override fun of(years: IntRange): AssetTaxRules {
        asked = years
        val answer = known
        return AssetTaxRules { year, category -> answer[category].takeIf { year in years } }
    }
}

/**
 * Stands in for tax-engine: adds up what it is sent without any tax rule, blocks a month that holds a row of type
 * [BLOCKED_TYPE], and answers proposals and files a test prepared. [failWith] makes every call fail.
 */
class FakeVatEngine : VatEngine {
    @Volatile var failWith: RuntimeException? = null

    @Volatile var proposal: PostingProposal? = null

    @Volatile var readFiles: ReadFiles? = null

    @Volatile var beforeAnswer: () -> Unit = {}

    @Volatile var filesChecksum: String = PACK_CHECKSUM

    /** The last month it was asked about. */
    @Volatile var asked: ReturnRequest? = null

    fun reset() {
        failWith = null
        proposal = null
        readFiles = null
        beforeAnswer = {}
        filesChecksum = PACK_CHECKSUM
        asked = null
    }

    override fun compute(request: ReturnRequest): ComputedReturn {
        failWith?.let { throw it }
        asked = request
        beforeAnswer()
        val sales = totals(request, Ledger.SALES)
        val purchases = totals(request, Ledger.PURCHASES)
        val findings = request.rows.filter { it.fields.documentType == BLOCKED_TYPE }.map { blocking(it.ref) }
        return ComputedReturn(
            currency = "EUR",
            packVersion = "2026.1",
            packChecksum = PACK_CHECKSUM,
            blocked = findings.isNotEmpty(),
            cells = listOf(ReturnCell("01", TEXT, sales.columns.values.sum(), false, TEXT, false)),
            sales = sales,
            purchases = purchases,
            viesRequired = false,
            vies = emptyList(),
            outcome = ReturnOutcome("carried_over", ZERO, ZERO, request.carriedCredit, CARRIED, listOf(OpenCredit(request.month, CARRIED))),
            findings = findings,
            verify = emptyList(),
            notChecked = emptyList(),
        )
    }

    override fun files(request: ReturnRequest): ReturnFiles {
        failWith?.let { throw it }
        if (request.rows.any { it.fields.documentType == BLOCKED_TYPE }) throw ReturnBlockedException(listOf(BLOCKING_CODE))
        val content = "DEKLAR ${request.month} ${request.registrant.declarant?.identifier.orEmpty()}".toByteArray()
        val sha = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(content))
        return ReturnFiles("2026.1", filesChecksum, listOf(ReturnFile("DEKLAR.TXT", 1, sha, content)))
    }

    override fun read(
        year: Int,
        files: List<SourceFile>,
    ): ReadFiles {
        failWith?.let { throw it }
        return readFiles ?: error("the test prepared no files")
    }

    override fun propose(
        year: Int,
        request: PostingRequest,
    ): PostingProposal {
        failWith?.let { throw it }
        return proposal ?: error("the test prepared no proposal")
    }

    private fun totals(
        request: ReturnRequest,
        ledger: Ledger,
    ): LedgerTotals {
        val rows = request.rows.filter { it.fields.ledger == ledger }
        val columns = rows.flatMap { it.fields.amounts.entries }.groupBy({ it.key }, { it.value }).mapValues { (_, all) -> all.sum() }
        return LedgerTotals(rows.size, columns)
    }

    private fun blocking(ref: String?) = Finding(BLOCKING_CODE, Severity.BLOCKS_FILING, "sales", 1, ref, null, null, null, TEXT, null)

    private fun Collection<BigDecimal>.sum(): BigDecimal = fold(ZERO, BigDecimal::add)

    companion object {
        const val BLOCKED_TYPE = "99"
        const val BLOCKING_CODE = "row.document_type"
        const val PACK_CHECKSUM = "pack-checksum"
        val TEXT = BgEn("Текст", "Text")
        val ZERO: BigDecimal = BigDecimal("0.00")
        val CARRIED: BigDecimal = BigDecimal("12.34")
    }
}
