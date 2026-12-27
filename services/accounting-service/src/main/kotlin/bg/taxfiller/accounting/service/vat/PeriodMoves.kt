package bg.taxfiller.accounting.service.vat

import bg.taxfiller.accounting.event.AccountingEventRecorder
import bg.taxfiller.accounting.event.PeriodFacts
import bg.taxfiller.accounting.model.AccountingMetrics
import bg.taxfiller.accounting.model.Caller
import bg.taxfiller.accounting.model.EngineUnavailableException
import bg.taxfiller.accounting.model.EntriesChangedException
import bg.taxfiller.accounting.model.PeriodIncompleteException
import bg.taxfiller.accounting.model.RecordTypes
import bg.taxfiller.accounting.model.RecordView
import bg.taxfiller.accounting.model.ReturnBlockedException
import bg.taxfiller.accounting.model.Severity
import bg.taxfiller.accounting.model.Stored
import bg.taxfiller.accounting.model.month.MonthStatus
import bg.taxfiller.accounting.model.month.Step
import bg.taxfiller.accounting.model.vat.ComputedReturn
import bg.taxfiller.accounting.model.vat.PeriodStatus
import bg.taxfiller.accounting.model.vat.ReturnFiles
import bg.taxfiller.accounting.model.vat.ReturnRequest
import bg.taxfiller.accounting.model.vat.Snapshot
import bg.taxfiller.accounting.model.vat.SnapshotFile
import bg.taxfiller.accounting.model.vat.VatEngine
import bg.taxfiller.accounting.model.vat.VatPeriod
import bg.taxfiller.accounting.model.vat.steps
import bg.taxfiller.accounting.model.vat.with
import bg.taxfiller.accounting.repository.vat.LedgerStore
import bg.taxfiller.accounting.repository.vat.SnapshotStore
import bg.taxfiller.accounting.service.MoveCommand
import bg.taxfiller.accounting.service.RecordSupport
import bg.taxfiller.accounting.service.month.MonthMoves
import bg.taxfiller.accounting.service.month.sha256
import java.util.UUID

/** What a move writes beside the month itself. */
data class MoveOutput(
    val snapshots: SnapshotStore,
    val ledgers: LedgerStore,
    val events: AccountingEventRecorder,
    val metrics: AccountingMetrics,
)

/** What tax-engine said about a month, and the state of the ledgers it was asked with. */
private class Computed(
    val stamp: String,
    val result: ComputedReturn,
    val files: ReturnFiles?,
)

/**
 * Moves a VAT month. Checking and closing ask tax-engine first, outside any transaction, and are then written only if
 * the month and its ledgers are still as they were when it was asked.
 */
class PeriodMoves(
    private val periods: PeriodService,
    private val support: RecordSupport,
    private val assembler: ReturnAssembler,
    private val checks: MonthChecks,
    private val engine: VatEngine,
    private val output: MoveOutput,
) {
    fun move(
        caller: Caller,
        id: UUID,
        command: MoveCommand,
    ): RecordView<VatPeriod> {
        val computed =
            when (command.to) {
                MonthStatus.CHECKED -> compute(caller, id, command, withFiles = false)
                MonthStatus.CLOSED -> compute(caller, id, command, withFiles = true)
                else -> null
            }
        return support.transactions.inFirm(caller.firmId) {
            val current = periods.locked(caller, id, command.ifMatch)
            val context = periods.moveOf(caller, current)
            val move = support.allowed(PeriodStatus.MACHINE, current, command.to, context, caller)
            if (computed != null && computed.stamp != output.ledgers.stamp(caller.firmId, id)) throw EntriesChangedException()
            val steps = MonthMoves.after(current.data.steps(), current.status, command, Step(caller.sub, support.now()))
            val data = current.data.with(steps)
            if (move.to == MonthStatus.CLOSED) close(caller, current, data.closes, computed ?: throw EngineUnavailableException())
            if (move.key == MonthStatus.REOPEN) output.ledgers.unnumber(caller.firmId, id)
            val updated = periods.save(current.copy(status = move.to, data = data))
            val note = MonthMoves.note(move.key, context.alone, steps)
            support.history(RecordTypes.VAT_PERIOD, updated, support.moved(caller, current.status, move.to, note))
            output.events.periodMoved(caller.eventActorId, facts(updated, current.status))
            output.metrics.periodMoved(move.to)
            periods.view(caller, updated)
        }
    }

    /** Asks tax-engine about the month as it is now; 422 when something is missing or a finding blocks filing. */
    private fun compute(
        caller: Caller,
        id: UUID,
        command: MoveCommand,
        withFiles: Boolean,
    ): Computed {
        val input =
            support.transactions.inFirm(caller.firmId) {
                val current = periods.locked(caller, id, command.ifMatch)
                support.allowed(PeriodStatus.MACHINE, current, command.to, periods.moveOf(caller, current), caller)
                val input = assembler.read(current)
                val missing = checks.missing(current, input.profile, checks.summaries(current)).filter { it.blocking }
                if (missing.isNotEmpty()) throw PeriodIncompleteException(missing.map { it.code })
                input
            }
        val request = assembler.request(input, command.input[PeriodStatus.DECLARANT_ID]?.trim()?.ifEmpty { null })
        val result = engine.compute(request)
        if (result.blocked) {
            throw ReturnBlockedException(result.findings.filter { it.severity == Severity.BLOCKS_FILING }.map { it.code })
        }
        return Computed(input.stamp, result, if (withFiles) files(request, result) else null)
    }

    /** The files, made by the same pack as [result]: a pack released between the two calls is a reason to try again. */
    private fun files(
        request: ReturnRequest,
        result: ComputedReturn,
    ): ReturnFiles {
        val files = engine.files(request)
        if (files.packChecksum != result.packChecksum) throw EngineUnavailableException()
        val damaged = files.files.any { sha256(it.content) != it.sha256 }
        if (damaged) throw EngineUnavailableException()
        return files
    }

    /** Numbers the ledgers and stores what the month was closed with. */
    private fun close(
        caller: Caller,
        period: Stored<VatPeriod>,
        revision: Int,
        computed: Computed,
    ) {
        val files = computed.files?.files.orEmpty()
        output.ledgers.number(caller.firmId, period.id)
        val snapshot =
            Snapshot(
                id = UUID.randomUUID(),
                periodId = period.id,
                revision = revision,
                packVersion = computed.result.packVersion,
                packChecksum = computed.result.packChecksum,
                currency = computed.result.currency,
                result = computed.result,
                checksum = Checksums.ofReturn(computed.result, files),
                closedAt = support.now(),
                closedBy = caller.sub,
                files = files.map { SnapshotFile(it.name, it.records, it.sha256) },
            )
        output.snapshots.insert(caller.firmId, snapshot, files)
    }

    private fun facts(
        period: Stored<VatPeriod>,
        from: String,
    ) = PeriodFacts(period.firmId, period.id, period.clientId, period.entityId, period.data.month, from, period.status)
}
