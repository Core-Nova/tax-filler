package bg.taxfiller.jurisdictions.bg.y2026

import bg.taxfiller.jurisdictions.bg.model.ReliefDocument
import java.math.BigDecimal

/**
 * Where a relief document type keeps what Appendix 10 asks for. [amountKey] is the amount the relief counts
 * (required); [wholeKey] an optional larger amount of the same document it is a part of (all the interest of the
 * year, the whole invoice with materials). [claimFromWhole] says whether the claim shown is the whole amount
 * (mortgage: interest paid against interest that counts) or the counted one (home repair: labour paid). The
 * appendix prints [shownFromWhole] ? whole : counted per document, with the fields named by [keys].
 */
internal class ReliefDocumentSpec(
    val docType: String,
    val amountKey: String,
    val wholeKey: String?,
    val claimFromWhole: Boolean,
    val shownFromWhole: Boolean,
    val keys: DocumentKeys,
)

/** The text fields of a relief document that Appendix 10 prints: its number, its date and the issuer's EIK. */
internal class DocumentKeys(
    val number: String,
    val date: String,
    val issuerEik: String,
)

/** One confirmed relief document: what it claims, the part that counts, and its Appendix 10 data. */
internal class ReadReliefDocument(
    val claimed: BigDecimal,
    val counted: BigDecimal,
    val document: ReliefDocument,
)

/**
 * Reads the confirmed documents of one relief type; an item without its required amount is reported and left out. A
 * whole amount below the counted part is reported (WARNING `relief_document_part_above_total`) and the counted part is
 * then taken as the whole.
 */
internal object ReliefDocuments2026 {
    fun read(
        run: Run2026,
        spec: ReliefDocumentSpec,
    ): List<ReadReliefDocument> = run.itemsOf(spec.docType).mapNotNull { readOne(run, ItemFields(run, it), spec) }

    private fun readOne(
        run: Run2026,
        fields: ItemFields,
        spec: ReliefDocumentSpec,
    ): ReadReliefDocument? {
        if (!fields.requireAmounts(spec.amountKey)) return null
        val counted = fields.amount(spec.amountKey) ?: return null
        val given = spec.wholeKey?.let { fields.amount(it) }
        if (given != null && given < counted) run.warning("relief_document_part_above_total", fields.ref)
        val whole = given?.max(counted) ?: counted
        val document =
            ReliefDocument(
                id = fields.item.id,
                refs = listOf(fields.ref),
                number = fields.text(spec.keys.number),
                date = fields.text(spec.keys.date),
                issuerEik = fields.text(spec.keys.issuerEik),
                amount = if (spec.shownFromWhole) whole else counted,
            )
        return ReadReliefDocument(if (spec.claimFromWhole) whole else counted, counted, document)
    }

    /** The claim of several documents: claimed and counted summed, refs and documents in item order. */
    fun claimOf(
        read: List<ReadReliefDocument>,
        cap: BigDecimal,
        refs: List<String>,
    ): ReliefClaim =
        ReliefClaim(
            claimed = read.sumOf { it.claimed },
            cap = cap,
            refs = refs + read.flatMap { it.document.refs },
            documents = read.map { it.document },
        )
}
