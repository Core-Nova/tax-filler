package bg.taxfiller.admin.service

import bg.taxfiller.admin.mapper.FlagEntityMapper
import bg.taxfiller.admin.model.FlagOverride
import bg.taxfiller.admin.repository.FlagHistoryReader
import bg.taxfiller.admin.repository.FlagValueReader
import bg.taxfiller.flags.model.FlagDefinition
import bg.taxfiller.flags.model.FlagSnapshot
import bg.taxfiller.flags.model.FlagState
import bg.taxfiller.flags.registry.FlagRegistry

/** Joins the registry with the stored overrides of one environment. Flags are only ever those in the registry. */
class FlagStateLoader(
    private val registry: FlagRegistry,
    private val values: FlagValueReader,
    private val history: FlagHistoryReader,
    private val mapper: FlagEntityMapper,
) {
    /** Every registry flag with its override (or null) for [environment]. */
    fun states(environment: String): List<FlagState> {
        val overrides = overrides(environment)
        return registry.definitions.map { FlagState(it, overrides[it.key]?.rule) }
    }

    fun definitions(): List<FlagDefinition> = registry.definitions

    fun find(flagKey: String): FlagDefinition? = registry.find(flagKey)

    fun overrides(environment: String): Map<String, FlagOverride> =
        values.findAll(environment).filter { registry.find(it.flagKey) != null }.associate { it.flagKey to mapper.toOverride(it) }

    fun snapshot(environment: String): FlagSnapshot = FlagSnapshot(environment, history.latestRevision(), states(environment))
}
