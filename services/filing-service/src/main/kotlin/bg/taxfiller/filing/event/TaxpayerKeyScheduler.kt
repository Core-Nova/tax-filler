package bg.taxfiller.filing.event

import bg.taxfiller.filing.service.TaxpayerKeyService
import bg.taxfiller.filing.service.TaxpayerResealService
import org.slf4j.LoggerFactory
import org.springframework.scheduling.annotation.Scheduled
import java.util.UUID

/**
 * AC09 background work on a timer: rewraps data keys whose KEK is no longer the active one, and walks the sealed tables
 * one batch per table and tick (re-seal to the taxpayer's data key or the active field key). Each instance keeps its own
 * cursors; two instances doing the same row is safe (compare-and-set). A failed tick is logged by kind and tried again.
 */
class TaxpayerKeyScheduler(
    private val keys: TaxpayerKeyService,
    private val reseal: TaxpayerResealService,
    private val batch: Int,
) {
    private val log = LoggerFactory.getLogger(TaxpayerKeyScheduler::class.java)
    private val cursors = HashMap<String, UUID>()

    @Scheduled(
        initialDelayString = "\${taxfiller.filing.crypto.reseal-interval-ms:300000}",
        fixedDelayString = "\${taxfiller.filing.crypto.reseal-interval-ms:300000}",
    )
    fun tick() {
        try {
            keys.rewrapBatch(batch)
        } catch (e: Exception) {
            log.warn("data key rewrap failed error={}", e.javaClass.simpleName)
        }
        reseal.tables.forEach { table ->
            try {
                val step = reseal.step(table, cursors[table] ?: TaxpayerResealService.START, batch)
                cursors[table] = step.next ?: TaxpayerResealService.START
            } catch (e: Exception) {
                log.warn("re-seal step failed table={} error={}", table, e.javaClass.simpleName)
            }
        }
    }
}
