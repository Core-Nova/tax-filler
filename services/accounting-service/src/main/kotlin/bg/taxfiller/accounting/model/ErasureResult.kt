package bg.taxfiller.accounting.model

import java.time.LocalDate

/** What erasing an entity's bookkeeping would remove ([dryRun]) or removed. [keepUntil] is null while the client is active. */
data class ErasureResult(
    val dryRun: Boolean,
    val periods: Int,
    val entries: Int,
    val snapshots: Int,
    val keepUntil: LocalDate?,
    /** Payroll has its own, longer term; null when the entity has none. */
    val payroll: PayrollErasure? = null,
)

/** The payroll records of the entity. [erased] says whether this request removed them. */
data class PayrollErasure(
    val people: Int,
    val runs: Int,
    val snapshots: Int,
    val keepUntil: LocalDate?,
    val erased: Boolean,
)
