package bg.taxfiller.submission.repository

import bg.taxfiller.submission.entity.PreparationEntity
import java.util.UUID

/**
 * Storage of preparations. Insert and read only: there is deliberately no update or delete,
 * and the database trigger refuses them as well ([ErasureRepository] and [CaseErasureRepository] are the only exceptions).
 */
interface PreparationRepository {
    /** Stores the row; false when a row for the same case and version, or the same idempotency key, already exists. */
    fun insert(entity: PreparationEntity): Boolean

    fun find(id: UUID): PreparationEntity?

    fun findByCaseVersion(
        caseId: UUID,
        caseVersion: Int,
    ): PreparationEntity?

    fun findByKey(
        taxpayerSub: UUID,
        idempotencyKey: String,
    ): PreparationEntity?

    /** Newest first. */
    fun listForCase(caseId: UUID): List<PreparationEntity>
}
