package bg.taxfiller.admin.entity

import java.time.Instant

/** Row of `flag_value`; [rule] is the JSON text of the rule. */
data class FlagValueEntity(
    val flagKey: String,
    val environment: String,
    val rule: String,
    val updatedBy: String,
    val updatedAt: Instant,
)

/** Row of `flag_history`; [id] is 0 until the database assigns it. */
data class FlagHistoryEntity(
    val id: Long,
    val flagKey: String,
    val environment: String,
    val changedBy: String,
    val changedAt: Instant,
    val oldRule: String?,
    val newRule: String?,
)
