package bg.taxfiller.security.envelope

import java.time.Clock
import java.time.Duration
import java.time.Instant

/**
 * A small bounded cache with a time to live, for unwrapped data keys (AC09): a key stays in memory at most [ttl] after it
 * was put, so a key destroyed on another instance stops being usable here within [ttl]. When full, the entry put
 * earliest goes first. Thread-safe; time from [clock]. Never logs keys or values.
 */
class TtlCache<K : Any, V : Any>(
    private val ttl: Duration,
    private val maxEntries: Int,
    private val clock: Clock,
) {
    private class Entry<V>(
        val value: V,
        val expiresAt: Instant,
    )

    private val entries = LinkedHashMap<K, Entry<V>>()

    init {
        require(!ttl.isNegative) { "the time to live must not be negative" }
        require(maxEntries > 0) { "the cache needs room for one entry" }
    }

    /** The value of [key] while it has not expired. */
    @Synchronized
    fun get(key: K): V? {
        val entry = entries[key] ?: return null
        if (clock.instant() < entry.expiresAt) return entry.value
        entries.remove(key)
        return null
    }

    /** Puts [value] for [key] for [ttl]; makes room by dropping expired entries, then the oldest. */
    @Synchronized
    fun put(
        key: K,
        value: V,
    ) {
        if (ttl.isZero) return
        val now = clock.instant()
        entries.remove(key)
        if (entries.size >= maxEntries) entries.entries.removeIf { now >= it.value.expiresAt }
        while (entries.size >= maxEntries) entries.remove(entries.keys.first())
        entries[key] = Entry(value, now.plus(ttl))
    }

    /** The cached value of [key], or [load]'s result, which is then cached. */
    fun getOrPut(
        key: K,
        load: () -> V,
    ): V = get(key) ?: load().also { put(key, it) }

    /** Forgets [key] (a destroyed key must not stay usable here). */
    @Synchronized
    fun evict(key: K) {
        entries.remove(key)
    }

    /** Forgets everything (a KEK was removed). */
    @Synchronized
    fun clear() = entries.clear()

    /** Entries held now, expired ones included until they are next touched. */
    @get:Synchronized
    val size: Int get() = entries.size
}
