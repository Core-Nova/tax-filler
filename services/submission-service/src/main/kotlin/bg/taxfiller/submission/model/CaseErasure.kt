package bg.taxfiller.submission.model

import java.util.UUID

/**
 * Which prepared copies of a return are to be deleted: those of versions below [beforeVersion], and only the copies of
 * [taxpayerId] when the event names the owner.
 */
data class CaseErasure(
    val caseId: UUID,
    val beforeVersion: Int = EVERY_VERSION,
    val taxpayerId: UUID? = null,
) {
    companion object {
        /** The case itself was deleted. */
        const val EVERY_VERSION = Int.MAX_VALUE
    }
}
