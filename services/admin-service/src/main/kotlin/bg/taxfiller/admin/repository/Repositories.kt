package bg.taxfiller.admin.repository

import bg.taxfiller.admin.entity.FlagHistoryEntity
import bg.taxfiller.admin.entity.FlagValueEntity

/** Reads the overrides of one environment. */
interface FlagValueReader {
    fun findAll(environment: String): List<FlagValueEntity>

    fun find(
        flagKey: String,
        environment: String,
    ): FlagValueEntity?
}

/** Writes an override; the previous one for the same flag and environment is replaced. */
interface FlagValueWriter {
    fun upsert(entity: FlagValueEntity)
}

/** Reads the change history. */
interface FlagHistoryReader {
    /** Newest first. */
    fun forFlag(
        flagKey: String,
        environment: String,
        limit: Int,
    ): List<FlagHistoryEntity>

    /** The id of the newest history row, 0 when nothing was ever changed. */
    fun latestRevision(): Long
}

/** Appends to the change history. */
interface FlagHistoryWriter {
    /** Returns the generated id, which is the store revision after the change. */
    fun append(entry: FlagHistoryEntity): Long
}
