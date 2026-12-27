package bg.taxfiller.accounting.model

import java.time.LocalDate

/** What erasing an entity's bookkeeping would remove ([dryRun]) or removed. [keepUntil] is null while the client is active. */
data class ErasureResult(
    val dryRun: Boolean,
    val periods: Int,
    val entries: Int,
    val snapshots: Int,
    val keepUntil: LocalDate?,
)
