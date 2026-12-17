package bg.taxfiller.filing.client

import bg.taxfiller.filing.model.JurisdictionList
import bg.taxfiller.filing.model.JurisdictionSource
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.concurrent.ConcurrentHashMap

/**
 * Keeps each caller's view of the registry for [ttl] (CY09: short, so a year an admin closes stops taking new cases
 * within that time). Keyed by the token `sub`, because the country flags are decided per caller. A failure is not cached
 * and nothing stale is served: when [delegate] throws, the caller gets the error (503 upstream). At most [maxEntries]
 * views are kept; expired ones are dropped first, then the map is cleared.
 */
class CachedJurisdictions(
    private val delegate: JurisdictionSource,
    private val clock: Clock,
    private val ttl: Duration,
    private val maxEntries: Int = DEFAULT_MAX_ENTRIES,
) : JurisdictionSource {
    private data class Entry(
        val list: JurisdictionList,
        val until: Instant,
    )

    private val entries = ConcurrentHashMap<String, Entry>()

    override fun list(
        subject: String,
        bearerToken: String,
    ): JurisdictionList {
        val now = clock.instant()
        entries[subject]?.takeIf { it.until.isAfter(now) }?.let { return it.list }
        val fresh = delegate.list(subject, bearerToken)
        if (entries.size >= maxEntries) trim(now)
        entries[subject] = Entry(fresh, now.plus(ttl))
        return fresh
    }

    private fun trim(now: Instant) {
        entries.entries.removeIf { !it.value.until.isAfter(now) }
        if (entries.size >= maxEntries) entries.clear()
    }

    private companion object {
        const val DEFAULT_MAX_ENTRIES = 10_000
    }
}
