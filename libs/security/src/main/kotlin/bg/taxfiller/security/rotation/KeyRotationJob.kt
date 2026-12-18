package bg.taxfiller.security.rotation

import org.slf4j.LoggerFactory

/** One batch of one source: what happened to its rows and whether the walk reached the end. */
data class ResealTick(
    val source: String,
    val resealed: Int,
    val changed: Int,
    val unreadable: Int,
    val finished: Boolean,
)

/**
 * Moves every sealed row of a service to its active key, a batch per source per [tick] (P07; filing-service's
 * TaxpayerResealService is the model). Each source keeps its own cursor in this instance; a walk that reaches the end
 * starts again from the top on the next tick, so rows another replica or a failed compare-and-set left behind are
 * picked up later. Idempotent: a row already on the active key is never due. Logs ids and counts only, never a value.
 */
class KeyRotationJob(
    private val service: String,
    sources: List<ResealSource<*>>,
    private val activeKeyId: String,
    private val batch: Int,
    private val sink: KeyUsageSink = KeyUsageSink { _, _ -> },
) {
    private val log = LoggerFactory.getLogger(KeyRotationJob::class.java)
    private val walkers = sources.map { Walker(it) }
    private var lastReport: List<KeyUsage> = emptyList()

    init {
        require(batch > 0) { "the re-seal batch must be positive" }
    }

    /** One batch of every source. */
    fun tick(): List<ResealTick> =
        walkers.map { walker ->
            val step = walker.step(activeKeyId, batch)
            if (step.resealed > 0 || step.unreadable > 0) {
                log.info(
                    "sealed values moved to the active key service={} source={} rows={} changed={} unreadable={}",
                    service,
                    step.source,
                    step.resealed,
                    step.changed,
                    step.unreadable,
                )
            }
            step
        }

    /** Walks every source from the top to its end; returns the rows re-sealed (tests and a manual run). */
    fun resealAll(): Int =
        walkers.sumOf { walker ->
            walker.restart()
            var total = 0
            do {
                val step = walker.step(activeKeyId, batch)
                total += step.resealed
            } while (!step.finished)
            total
        }

    /**
     * Counts the rows per key id of every source, hands them to the sink and logs one line per source when any row is
     * still on an old key or the counts changed since the last report.
     */
    fun report(): List<KeyUsage> {
        val usage = walkers.map { KeyUsage(it.name, activeKeyId, it.usage()) }
        usage.filter { it.oldRows > 0 || it !in lastReport }.forEach {
            log.info(
                "sealed rows by key id service={} source={} active={} oldRows={} keys={}",
                service,
                it.source,
                it.activeKeyId,
                it.oldRows,
                it.rowsByKeyId.entries.joinToString(",") { (id, count) -> "$id:$count" },
            )
        }
        lastReport = usage
        sink.record(service, usage)
        return usage
    }

    /** One source and where its walk is. */
    private class Walker<R : Any>(
        private val source: ResealSource<R>,
    ) {
        private var cursor: R? = null

        val name: String get() = source.name

        fun usage(): Map<String, Long> = source.usage()

        fun restart() {
            cursor = null
        }

        fun step(
            activeKeyId: String,
            limit: Int,
        ): ResealTick {
            val rows = source.due(activeKeyId, cursor, limit)
            val outcomes = rows.map { source.reseal(it, activeKeyId) }
            val finished = rows.size < limit
            cursor = if (finished) null else rows.last()
            return ResealTick(
                source.name,
                outcomes.count { it == ResealOutcome.RESEALED },
                outcomes.count { it == ResealOutcome.CHANGED },
                outcomes.count { it == ResealOutcome.UNREADABLE },
                finished,
            )
        }
    }
}
