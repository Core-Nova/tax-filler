package bg.taxfiller.admin.dto

import java.time.Instant

/** The targeting of one flag as sent and received over HTTP. Mirrors `FlagRule`. */
data class FlagRuleDto(
    val everyone: Boolean = false,
    val percentage: Int? = null,
    val allowList: List<String> = emptyList(),
    val roles: List<String> = emptyList(),
    val variant: String? = null,
)

/** Body of `PUT /v1/admin/flags/{key}`: the whole rule replaces the previous one. */
typealias UpdateFlagRequest = FlagRuleDto

/** One flag in the snapshot: definition, plus the override for the snapshot's environment or null. */
data class FlagStateDto(
    val key: String,
    val description: String,
    val owner: String,
    val type: String,
    val default: Any,
    val client: Boolean,
    val removeBy: String,
    val variants: List<String>,
    val rule: FlagRuleDto?,
)

/** Response of `GET /v1/flags/snapshot`. */
data class FlagSnapshotDto(
    val environment: String,
    val revision: Long,
    val flags: List<FlagStateDto>,
)

/** One flag in the admin list. [effective] is the value an anonymous caller gets now. */
data class AdminFlagDto(
    val flag: FlagStateDto,
    val effective: Any,
    val updatedBy: String?,
    val updatedAt: Instant?,
)

/** Response of `GET /v1/admin/flags`. */
data class AdminFlagListDto(
    val environment: String,
    val flags: List<AdminFlagDto>,
)

data class FlagChangeDto(
    val id: Long,
    val changedBy: String,
    val changedAt: Instant,
    val oldRule: FlagRuleDto?,
    val newRule: FlagRuleDto?,
)

/** Response of the dry-run `GET /v1/admin/flags/{key}/evaluate`. */
data class EvaluationDto(
    val key: String,
    val environment: String,
    val value: Any,
)
