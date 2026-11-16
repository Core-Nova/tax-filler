package bg.taxfiller.flags.store

import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.TimeUnit

/** Refreshes the store at start and then every [periodSeconds] (30 by default), as the safety net under events. */
class SnapshotRefresher(
    private val store: FlagSnapshotStore,
    private val periodSeconds: Long = DEFAULT_PERIOD_SECONDS,
) : AutoCloseable {
    private val executor: ScheduledExecutorService =
        Executors.newSingleThreadScheduledExecutor { task ->
            Thread(task, "flags-refresh").also { it.isDaemon = true }
        }

    /** The first fetch runs at once, in the background; evaluation uses the defaults until it lands. */
    fun start(): SnapshotRefresher {
        executor.scheduleAtFixedRate({ store.refresh() }, 0, periodSeconds, TimeUnit.SECONDS)
        return this
    }

    /** Refresh now, off the caller's thread; used when `flags.changed` arrives. */
    fun refreshSoon() {
        if (!executor.isShutdown) executor.execute { store.refresh() }
    }

    override fun close() {
        executor.shutdownNow()
    }

    companion object {
        const val DEFAULT_PERIOD_SECONDS = 30L
    }
}
