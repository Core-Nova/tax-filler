package bg.taxfiller.admin.service

import bg.taxfiller.flags.model.FlagDefinition
import bg.taxfiller.flags.model.FlagRule
import bg.taxfiller.flags.model.FlagType

/** What one development seed did, by flag key: switched on, or left alone because an override already existed. */
data class DevFlagSeedResult(
    val turnedOn: List<String>,
    val kept: List<String>,
    val unknown: List<String>,
)

/**
 * Development only: switches flags on for everyone in one environment, through the same change path as the admin
 * panel (validated, in the history with the actor [ACTOR], announced on `flags.changed`). A flag that already has an
 * override keeps it, so a value set by hand in the panel, or written back by an e2e spec, survives a restart.
 * Only boolean flags are switched; a variant flag is never chosen.
 */
class DevFlagSeeder(
    private val loader: FlagStateLoader,
    private val commands: FlagChangeCommands,
) {
    fun seed(
        environment: String,
        turnOn: List<String>,
        except: List<String>,
    ): DevFlagSeedResult {
        val (chosen, unknown) = select(loader.definitions(), turnOn, except.toSet())
        val overrides = loader.overrides(environment)
        val (kept, missing) = chosen.partition { it.key in overrides }
        missing.forEach { commands.change(it, environment, ACTOR, FlagRule(everyone = true)) }
        return DevFlagSeedResult(missing.map { it.key }, kept.map { it.key }, unknown)
    }

    companion object {
        /** The history's `changed_by` of a seeded value: no person, the development seed. */
        const val ACTOR = "dev-seed"

        /** The selector word for every boolean flag the BFF gives to the client app (`client: true`). */
        const val CLIENT = "client"

        /** The boolean flags [turnOn] names (keys, or [CLIENT]) less [except], and the names that match no such flag. */
        fun select(
            definitions: List<FlagDefinition>,
            turnOn: List<String>,
            except: Set<String>,
        ): Pair<List<FlagDefinition>, List<String>> {
            val names = turnOn.map { it.trim() }.filter { it.isNotEmpty() }.toSet()
            val booleans = definitions.filter { it.type == FlagType.BOOLEAN }
            val chosen =
                booleans.filter { (it.key in names || (CLIENT in names && it.client)) && it.key !in except }
            val known = booleans.map { it.key }.toSet() + CLIENT
            return chosen to names.filter { it !in known }
        }
    }
}
