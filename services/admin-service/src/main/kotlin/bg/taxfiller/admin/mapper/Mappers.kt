package bg.taxfiller.admin.mapper

import bg.taxfiller.admin.dto.AdminFlagDto
import bg.taxfiller.admin.dto.FlagChangeDto
import bg.taxfiller.admin.dto.FlagRuleDto
import bg.taxfiller.admin.dto.FlagSnapshotDto
import bg.taxfiller.admin.dto.FlagStateDto
import bg.taxfiller.admin.entity.FlagHistoryEntity
import bg.taxfiller.admin.entity.FlagValueEntity
import bg.taxfiller.admin.model.FlagChange
import bg.taxfiller.admin.model.FlagListing
import bg.taxfiller.admin.model.FlagOverride
import bg.taxfiller.flags.model.FlagRule
import bg.taxfiller.flags.model.FlagSnapshot
import bg.taxfiller.flags.model.FlagState
import com.fasterxml.jackson.databind.ObjectMapper

/** Entity (JSON text) to model; the other direction is only needed for rules. */
class FlagEntityMapper(
    private val json: ObjectMapper,
) {
    fun toJson(rule: FlagRule): String = json.writeValueAsString(rule)

    fun toRule(text: String): FlagRule = json.readValue(text, FlagRule::class.java)

    fun toOverride(entity: FlagValueEntity): FlagOverride = FlagOverride(toRule(entity.rule), entity.updatedBy, entity.updatedAt)

    fun toChange(entity: FlagHistoryEntity): FlagChange =
        FlagChange(
            id = entity.id,
            flagKey = entity.flagKey,
            environment = entity.environment,
            changedBy = entity.changedBy,
            changedAt = entity.changedAt,
            oldRule = entity.oldRule?.let(::toRule),
            newRule = entity.newRule?.let(::toRule),
        )
}

/** Model to the public contract and back for the rule. */
class FlagDtoMapper {
    fun toDto(rule: FlagRule): FlagRuleDto =
        FlagRuleDto(rule.everyone, rule.percentage, rule.allowList.sorted(), rule.roles.sorted(), rule.variant)

    fun toRule(dto: FlagRuleDto): FlagRule = FlagRule(dto.everyone, dto.percentage, dto.allowList.toSet(), dto.roles.toSet(), dto.variant)

    fun toDto(state: FlagState): FlagStateDto {
        val definition = state.definition
        return FlagStateDto(
            key = definition.key,
            description = definition.description,
            owner = definition.owner,
            type = definition.type.code,
            default = definition.default,
            client = definition.client,
            removeBy = definition.removeBy.toString(),
            variants = definition.variants,
            rule = state.rule?.let(::toDto),
        )
    }

    fun toDto(snapshot: FlagSnapshot): FlagSnapshotDto =
        FlagSnapshotDto(snapshot.environment, snapshot.revision, snapshot.flags.map(::toDto))

    fun toDto(listing: FlagListing): AdminFlagDto =
        AdminFlagDto(
            flag = toDto(FlagState(listing.definition, listing.override?.rule)),
            effective = listing.effective,
            updatedBy = listing.override?.updatedBy,
            updatedAt = listing.override?.updatedAt,
        )

    fun toDto(change: FlagChange): FlagChangeDto =
        FlagChangeDto(change.id, change.changedBy, change.changedAt, change.oldRule?.let(::toDto), change.newRule?.let(::toDto))
}
