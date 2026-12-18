package bg.taxfiller.filing.service

import bg.taxfiller.filing.mapper.TaxpayerDetailsMapper
import bg.taxfiller.filing.model.DocumentValues
import bg.taxfiller.filing.model.HistoryChange
import bg.taxfiller.filing.model.HistoryKind
import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.filing.repository.CaseRepository
import bg.taxfiller.filing.repository.ItemRepository
import bg.taxfiller.filing.repository.TaxpayerDetailsRepository
import bg.taxfiller.web.ConflictException
import org.springframework.stereotype.Component
import org.springframework.transaction.annotation.Propagation
import org.springframework.transaction.annotation.Transactional
import java.util.UUID

/**
 * Fills a new correction with the frozen data of the filed case it corrects (PV20): the answers in force, the details
 * and the stored document values, all as version 1 of the correction, each with its history entry (so compare and
 * restore of the correction see a complete history). Not copied: computations (recomputed for the correction),
 * pending scans, document requests and approval marks. Sealed details are opened and sealed again for the new case
 * (the cipher binds each value to its case id). Runs in the caller's transaction.
 */
@Component
class CorrectionPrefill(
    private val cases: CaseRepository,
    private val details: TaxpayerDetailsRepository,
    private val detailsMapper: TaxpayerDetailsMapper,
    private val items: ItemRepository,
) {
    /** Copies [original] into the empty correction [correctionId]; returns the correction's version afterwards. */
    @Transactional(propagation = Propagation.MANDATORY)
    fun copy(
        original: TaxCase,
        correctionId: UUID,
        actor: UUID,
    ): Int {
        val version =
            cases.bumpVersion(correctionId, 0, actor) ?: throw ConflictException("case_changed", "Someone else changed this return")
        val link = mapOf("originalCaseId" to original.id.toString(), "originalVersion" to original.version)
        cases.recordHistory(HistoryChange(correctionId, HistoryKind.CORRECTION_STARTED, original.id.toString(), actor, version, null, link))
        cases.answers(original.id).forEach { (key, value) -> value?.let { cases.writeAnswer(correctionId, key, it, actor, version) } }
        copyDetails(original.id, correctionId, actor, version)
        copyDocuments(original.id, correctionId, actor)
        return version
    }

    private fun copyDetails(
        from: UUID,
        to: UUID,
        actor: UUID,
        version: Int,
    ) {
        val row = details.find(from) ?: return
        val opened = detailsMapper.toModel(row)
        details.save(detailsMapper.toRow(to, opened, actor))
        cases.recordHistory(HistoryChange(to, HistoryKind.DETAILS_CHANGED, DETAILS, actor, version, null, opened))
    }

    /** One `document_confirmed` entry per document, with the same document id and source as in the original. */
    private fun copyDocuments(
        from: UUID,
        to: UUID,
        actor: UUID,
    ) {
        items.forCase(from).groupBy { it.documentId }.forEach { (documentId, fields) ->
            val first = fields.first()
            val values = fields.mapNotNull { f -> f.value?.let { f.key to it } }.toMap()
            items.replaceForDocument(to, DocumentValues(documentId, first.docType, first.source, values), actor)
        }
    }

    private companion object {
        /** Subject of a details entry, as [TaxpayerDetailsService] writes it. */
        const val DETAILS = "details"
    }
}
