package bg.taxfiller.work.service

import bg.taxfiller.records.AbsenceCover
import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.RecordTables
import bg.taxfiller.work.model.RecordView
import bg.taxfiller.work.model.RunningTimer
import bg.taxfiller.work.model.StoredRecord
import bg.taxfiller.work.model.TimeEntryKind
import bg.taxfiller.work.model.ValidationFailedException
import bg.taxfiller.work.model.WorkPermissions
import bg.taxfiller.work.repository.RateStore
import bg.taxfiller.work.repository.TimerStore
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ObjectNode
import java.time.Clock
import java.time.Instant
import java.util.UUID

/** What a timer is started on: a job or a task (or neither: firm time), and whether its time is billable (null: the service's default). */
data class TimerTarget(
    val jobId: UUID?,
    val taskId: UUID?,
    val billable: Boolean?,
)

/** A timer as it stands at [now] (server time, so a device with a wrong clock still shows the right elapsed time). */
data class TimerState(
    val timer: RunningTimer?,
    val now: Instant,
)

/** The entry a stopped timer made ([entry] is null when it had run no second), and how many minutes it holds. */
data class StoppedTimer(
    val entry: RecordView?,
    val minutes: Int,
)

/** A started timer, and the entry of the timer it stopped (the member has one timer: starting another stops the first). */
data class StartedTimer(
    val state: TimerState,
    val stopped: StoppedTimer?,
)

/** What the timer service uses besides the record commands. */
data class TimerPorts(
    val timers: TimerStore,
    val rates: RateStore,
    val hooks: TimeEntryHooks,
    val store: RecordStore,
    val clients: ClientReferences,
)

/**
 * AF24 (flag `firm.time_tracking`): one timer per member, kept on the server (the primary key of `running_timer` is the
 * rule), so it survives a restart of the app. `start` on a job or task (the same one that is paused resumes; another
 * stops the running one first and logs it), `pause`, `resume`, `stop` and `discard`. Stopping logs a time entry of the
 * member for today, made by the entry rules like a manual one (client access, locked week, history line naming the
 * member), with `source: timer`, minutes rounded by the firm's rule ([bg.taxfiller.work.model.TimeRounding]) and `billable` from the
 * timer (set at start: the caller's choice, else the service's default). A stop the rules refuse (a submitted week: 409) keeps the
 * timer. Everyone with `time.submit` runs their own timer; nobody touches another member's.
 */
class TimerService(
    private val core: RecordCore,
    private val commands: RecordCommandService,
    private val ports: TimerPorts,
    private val json: ObjectMapper,
    private val clock: Clock,
) {
    private val transactions = core.transactions

    fun current(caller: Caller): TimerState =
        transactions.inFirm(caller.firmId) { TimerState(ports.timers.find(caller.firmId, caller.sub), clock.instant()) }

    fun start(
        caller: Caller,
        target: TimerTarget,
    ): StartedTimer =
        transactions.inFirm(caller.firmId) {
            val firm = caller.firmId
            val running = ports.timers.find(firm, caller.sub, forUpdate = true)
            if (running != null && running.sameTarget(target.jobId, target.taskId)) {
                return@inFirm StartedTimer(TimerState(resumed(caller, running), clock.instant()), null)
            }
            val fresh = freshTimer(caller, target)
            val stopped = running?.let { finish(caller, it) }
            ports.timers.save(firm, fresh, clock.instant())
            StartedTimer(TimerState(fresh, clock.instant()), stopped)
        }

    fun pause(caller: Caller): TimerState =
        transactions.inFirm(caller.firmId) {
            val timer = held(caller)
            val now = clock.instant()
            val paused =
                if (timer.paused) timer else timer.copy(accumulatedSeconds = timer.elapsedSeconds(now), segmentStartedAt = null)
            ports.timers.save(caller.firmId, paused, now)
            TimerState(paused, now)
        }

    fun resume(caller: Caller): TimerState =
        transactions.inFirm(caller.firmId) { TimerState(resumed(caller, held(caller)), clock.instant()) }

    /** Logs the entry and removes the timer; the entry rules' refusal (a submitted week) leaves the timer as it was. */
    fun stop(
        caller: Caller,
        note: String?,
    ): StoppedTimer =
        transactions.inFirm(caller.firmId) {
            val timer = held(caller)
            finish(caller, timer, note)
        }

    /** Removes the timer without logging anything. */
    fun discard(caller: Caller) {
        transactions.inFirm(caller.firmId) {
            held(caller)
            ports.timers.remove(caller.firmId, caller.sub)
        }
    }

    private fun held(caller: Caller): RunningTimer =
        ports.timers.find(caller.firmId, caller.sub, forUpdate = true) ?: throw ValidationFailedException(TIMER, "no_timer")

    private fun resumed(
        caller: Caller,
        timer: RunningTimer,
    ): RunningTimer {
        if (!timer.paused) return timer
        val now = clock.instant()
        return timer.copy(segmentStartedAt = now).also { ports.timers.save(caller.firmId, it, now) }
    }

    private fun freshTimer(
        caller: Caller,
        target: TimerTarget,
    ): RunningTimer {
        val job = target.jobId?.let { found(RecordTables.JOB, caller, it, TimeEntryKind.JOB_ID) }
        val task = target.taskId?.let { found(RecordTables.TASK, caller, it, TimeEntryKind.TASK_ID) }
        val client = job?.clientId ?: task?.clientId
        if (client != null) ports.clients.requireClient(caller, client, WorkPermissions.TIME_SUBMIT)
        val service = job?.data?.path(SERVICE_KEY)?.asText(null)
        val billable = target.billable ?: ports.hooks.billableDefault(caller.firmId, service)
        val now = clock.instant()
        return RunningTimer(caller.sub, target.jobId, target.taskId, client, billable, now, now, 0)
    }

    private fun found(
        table: String,
        caller: Caller,
        id: UUID,
        field: String,
    ): StoredRecord =
        ports.store.reader
            .find(table, caller.firmId, id)
            ?.let(ports.store.rows::toModel)
            ?: throw ValidationFailedException(field, "not_found")

    private fun finish(
        caller: Caller,
        timer: RunningTimer,
        note: String? = null,
    ): StoppedTimer {
        val now = clock.instant()
        val minutes =
            ports.rates
                .cards(caller.firmId)
                .rounding
                .minutesOf(timer.elapsedSeconds(now))
        ports.timers.remove(caller.firmId, caller.sub)
        if (minutes == 0) return StoppedTimer(null, 0)
        val data: ObjectNode =
            json.createObjectNode().apply {
                put(TimeEntryKind.MEMBER_ID, caller.sub)
                timer.jobId?.let { put(TimeEntryKind.JOB_ID, it.toString()) }
                timer.taskId?.let { put(TimeEntryKind.TASK_ID, it.toString()) }
                put(TimeEntryKind.DATE, AbsenceCover.dayOf(now).toString())
                put(TimeEntryKind.MINUTES, minutes)
                put(TimeEntryKind.BILLABLE, timer.billable)
                note?.takeIf { it.isNotBlank() }?.let { put(NOTE, it.trim()) }
            }
        val source = json.createObjectNode().put(TimeEntryKind.SOURCE, TimeEntryKind.SOURCE_TIMER)
        val entry = commands.createIn(TimeEntryKind, caller, data, source)
        return StoppedTimer(core.views.view(TimeEntryKind, caller, entry), minutes)
    }

    private companion object {
        const val TIMER = "timer"
        const val NOTE = "note"
        const val SERVICE_KEY = "serviceKey"
    }
}
