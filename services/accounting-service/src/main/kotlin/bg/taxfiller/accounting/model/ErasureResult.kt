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
    /** The company tax years; kept as long as the other books. */
    val corporateYears: Int = 0,
    /** The double-entry books, removed with the VAT months; null when the entity has none. */
    val bookkeeping: BookkeepingErasure? = null,
)

/** The double-entry books of the entity. [periods] counts months and years. */
data class BookkeepingErasure(
    val accounts: Int,
    val entries: Int,
    val movements: Int,
    val assets: Int,
    val periods: Int,
)

/** The payroll records of the entity. [erased] says whether this request removed them. */
data class PayrollErasure(
    val people: Int,
    val runs: Int,
    val snapshots: Int,
    val keepUntil: LocalDate?,
    val erased: Boolean,
)
