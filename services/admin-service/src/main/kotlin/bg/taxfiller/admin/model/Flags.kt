package bg.taxfiller.admin.model

import bg.taxfiller.flags.model.FlagDefinition
import bg.taxfiller.flags.model.FlagRule
import java.time.Instant

/** A stored override of one flag in one environment: the rule and who set it last. */
data class FlagOverride(
    val rule: FlagRule,
    val updatedBy: String,
    val updatedAt: Instant,
)

/** One flag as the admin panel lists it: definition, override, and what an anonymous caller gets today. */
data class FlagListing(
    val definition: FlagDefinition,
    val override: FlagOverride?,
    val effective: Any,
)

/** A row of the change history. [oldRule] is null for the first override, [newRule] is never null today. */
data class FlagChange(
    val id: Long,
    val flagKey: String,
    val environment: String,
    val changedBy: String,
    val changedAt: Instant,
    val oldRule: FlagRule?,
    val newRule: FlagRule?,
)

/** What a recorded change leaves behind for the caller: the store revision after it. */
data class RecordedChange(
    val revision: Long,
)
