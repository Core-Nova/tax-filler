package bg.taxfiller.flags.store

import bg.taxfiller.flags.client.SnapshotSource
import bg.taxfiller.flags.model.FlagSnapshot
import bg.taxfiller.flags.model.FlagState
import bg.taxfiller.flags.registry.FlagRegistry
import org.slf4j.LoggerFactory
import java.util.concurrent.atomic.AtomicReference

/**
 * The snapshot a reader evaluates against. It starts as the registry defaults (no overrides), is
 * replaced on every successful fetch and stays as it was when a fetch fails, so admin-service being
 * down never changes behaviour. Evaluation never waits for the network.
 */
class FlagSnapshotStore(
    private val registry: FlagRegistry,
    private val source: SnapshotSource,
    environment: String,
) {
    private val log = LoggerFactory.getLogger(FlagSnapshotStore::class.java)
    private val held = AtomicReference(defaults(environment))

    fun current(): FlagSnapshot = held.get()

    /** Fetches and swaps in a new snapshot; false (and the old snapshot kept) when the fetch failed. */
    @Suppress("TooGenericExceptionCaught") // the source is an interface: any failure keeps the old snapshot
    fun refresh(): Boolean =
        try {
            held.set(withRegistryFlags(source.fetch()))
            true
        } catch (e: Exception) {
            log.warn("flag snapshot not refreshed, keeping revision {}: {}", held.get().revision, e.javaClass.simpleName)
            false
        }

    private fun defaults(environment: String): FlagSnapshot =
        FlagSnapshot(environment, NO_REVISION, registry.definitions.map { FlagState(it, null) })

    /** A flag the registry has but admin-service did not list (an older admin-service) keeps its default. */
    private fun withRegistryFlags(snapshot: FlagSnapshot): FlagSnapshot {
        val missing = registry.definitions.filter { snapshot.find(it.key) == null }.map { FlagState(it, null) }
        return snapshot.copy(flags = snapshot.flags + missing)
    }

    companion object {
        const val NO_REVISION = -1L
    }
}
