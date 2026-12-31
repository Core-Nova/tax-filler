package bg.taxfiller.practice.service

import org.slf4j.LoggerFactory
import java.util.UUID

/** How a pass went: contracts [started], and [failed] ones, which stay waiting for the next pass. */
data class StartRun(
    val started: Int,
    val failed: Int,
) {
    operator fun plus(other: StartRun): StartRun = StartRun(started + other.started, failed + other.failed)

    companion object {
        val NOTHING = StartRun(0, 0)
    }
}

/** One reason signed work waits, and how it starts. */
interface WaitingStarts {
    /** The firms with something that may start; called with no firm bound. */
    fun firms(): List<UUID>

    /** The proposals of [firmId] that may start (of [clientId] only when given), in the firm's transaction. */
    fun due(
        firmId: UUID,
        clientId: UUID?,
    ): List<UUID>

    /** Starts one when it still may, in a firm transaction of its own; false when it has to wait on. */
    fun start(
        firmId: UUID,
        proposalId: UUID,
    ): Boolean
}

/**
 * Starts signed work that waited: a consumer's withdrawal period (V44) or the AML clearance (V47). Every contract starts in
 * a transaction of its own: one that fails is logged by its ids and the kind of the error, stays waiting and is tried again
 * at the next pass, and never stops another contract or firm.
 */
class WaitingWork(
    private val transactions: FirmTransactions,
    private val kinds: List<WaitingStarts>,
) {
    private val log = LoggerFactory.getLogger(WaitingWork::class.java)

    /** One pass over every firm. */
    fun runOnce(): StartRun {
        val run =
            kinds.fold(StartRun.NOTHING) { sum, kind ->
                transactions.withoutFirm { kind.firms() }.fold(sum) { all, firm -> all + firmRun(kind, firm, null) }
            }
        if (run.failed > 0) log.warn("waiting work: started={} failed={}", run.started, run.failed)
        return run
    }

    /** What waited for one client group. */
    fun startFor(
        firmId: UUID,
        clientId: UUID,
    ): StartRun = kinds.fold(StartRun.NOTHING) { sum, kind -> sum + firmRun(kind, firmId, clientId) }

    @Suppress("TooGenericExceptionCaught") // whatever stops one firm must not stop the next
    private fun firmRun(
        kind: WaitingStarts,
        firmId: UUID,
        clientId: UUID?,
    ): StartRun =
        try {
            transactions
                .inFirm(firmId) { kind.due(firmId, clientId) }
                .fold(StartRun.NOTHING) { sum, proposal -> sum + one(kind, firmId, proposal) }
        } catch (e: RuntimeException) {
            log.warn("waiting work not read firm={} error={}", firmId, e.javaClass.simpleName)
            StartRun(0, 1)
        }

    @Suppress("TooGenericExceptionCaught") // whatever stops one contract must not stop the next
    private fun one(
        kind: WaitingStarts,
        firmId: UUID,
        proposalId: UUID,
    ): StartRun =
        try {
            if (transactions.inFirm(firmId) { kind.start(firmId, proposalId) }) StartRun(1, 0) else StartRun.NOTHING
        } catch (e: RuntimeException) {
            // the message may quote a record's data: only its kind is logged
            log.warn("waiting work not started firm={} proposal={} error={}", firmId, proposalId, e.javaClass.simpleName)
            StartRun(0, 1)
        }
}
