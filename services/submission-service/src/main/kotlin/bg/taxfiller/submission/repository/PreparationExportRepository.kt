package bg.taxfiller.submission.repository

import bg.taxfiller.submission.entity.PreparationEntity
import java.util.UUID

/** Read-only access for the owner's data export (M14): every preparation of one taxpayer, newest first. */
interface PreparationExportRepository {
    fun listForTaxpayer(taxpayerSub: UUID): List<PreparationEntity>
}
