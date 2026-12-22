package bg.taxfiller.work.service

import bg.taxfiller.records.AbsenceCover
import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.FeatureFlags
import bg.taxfiller.work.model.RequestKind
import bg.taxfiller.work.model.RequestProgress
import bg.taxfiller.work.model.ReturnNoticeKeys
import bg.taxfiller.work.model.StoredRecord
import bg.taxfiller.work.repository.RequestReminderStore
import java.time.LocalDate
import java.util.UUID

/**
 * When the client of an open request is reminded on its own: [days] after it went out (`3, 7`), then every
 * [repeatDays], at most [max] times. The reminders count from `sentOn` and only the scheduled ones move the cadence.
 */
data class ReminderCadence(
    val days: List<Int> = listOf(3, 7),
    val repeatDays: Int = 7,
    val max: Int = 12,
) {
    /** Days after sending at which scheduled reminder number [n] (from 0) is due. */
    fun offset(n: Int): Int = if (n < days.size) days[n] else days.last() + (n - days.size + 1) * repeatDays

    fun due(
        sentOn: LocalDate,
        sent: Int,
        today: LocalDate,
    ): Boolean = days.isNotEmpty() && sent < max && !today.isBefore(sentOn.plusDays(offset(sent).toLong()))
}

/** What the sweep uses for a return's request and the line states (AF58): the line releases and the weekly cadence. */
data class ReturnReminderPorts(
    val lines: RequestLineService,
    /** Days between two `work.request.missing` reminders of a return's request (`taxfiller.work.returns.missing-every-days`). */
    val missingEveryDays: Int,
)

/**
 * Scheduled reminders for open document requests (AF09, flag `firm.document_requests`, read per firm). [sweep] reminds
 * the portal contacts of each request that has reached its next day in the cadence, through [RequestItemService.remind]
 * (the same `notify.requested`, so quiet hours and channels are notification-service's). A request stops being
 * reminded when it is complete or cancelled (not open), and a client group is reminded once a day: a second open
 * request of the group waits for tomorrow, as does one nudged by hand today.
 *
 * AF58 (flag `portal.return_documents`): first the `not_available_yet` lines whose day has come are needed again
 * ([RequestLineService.releaseDue]); then only a request with a required line still `needed` or `rejected` is reminded
 * (a line not available yet, one she does not have, one sent or accepted is never reminded about), and a return's
 * request gets `work.request.missing` every [ReturnReminderPorts.missingEveryDays] days from `sentOn` instead of the
 * AF09 cadence. With the flag off a return's request is not reminded.
 */
class RequestReminderService(
    core: RecordCore,
    private val store: RequestReminderStore,
    private val items: RequestItemService,
    private val flags: FeatureFlags,
    private val cadence: ReminderCadence,
    private val returns: ReturnReminderPorts? = null,
) {
    private val transactions = core.transactions
    private val rows = core.store.rows
    private val clock = core.clock

    /** One pass over every firm with an open request; returns how many requests were reminded. */
    fun sweep(): Int {
        val today = LocalDate.ofInstant(clock.instant(), AbsenceCover.FIRM_ZONE)
        val firms = transactions.withoutFirm { store.firmsWithOpenRequests() }
        return firms
            .map { FirmFlags(it, on(FeatureFlags.DOCUMENT_REQUESTS, it), returns != null && on(FeatureFlags.RETURN_DOCUMENTS, it)) }
            .filter { it.general || it.lines }
            .sumOf { firm -> transactions.inFirm(firm.id) { remindFirm(firm, today) } }
    }

    private fun on(
        flag: String,
        firmId: UUID,
    ): Boolean = flags.enabled(flag, firmId.toString(), emptySet())

    private fun remindFirm(
        firm: FirmFlags,
        today: LocalDate,
    ): Int {
        if (firm.lines) store.openRequests(firm.id).forEach { returns!!.lines.releaseDue(firm.id, it.id, today) }
        val open = store.openRequests(firm.id).map(rows::toModel)
        val reminded =
            open
                .filter { it.data.path(RequestKind.LAST_REMINDER_ON).asText("") == today.toString() }
                .mapNotNull { it.clientId }
                .toMutableSet()
        return open.count { request ->
            val client = request.clientId
            val key = keyOf(request, firm, today)
            val go = client != null && client !in reminded && key != null
            if (go) {
                items.remind(Caller.system(firm.id), request.id, scheduled = true, eventKey = key!!)
                reminded.add(client!!)
            }
            go
        }
    }

    /** The notice key [request] is due for today, or null when it is not reminded today. */
    private fun keyOf(
        request: StoredRecord,
        firm: FirmFlags,
        today: LocalDate,
    ): String? {
        val isReturn = request.data.path(RequestKind.KIND).asText("") == RequestKind.KIND_RETURN
        val sentOn =
            request.data
                .path(RequestKind.SENT_ON)
                .asText(null)
                ?.let(LocalDate::parse)
        return when {
            sentOn == null -> null
            firm.lines && !RequestProgress.missing(request.data.path(RequestKind.ITEMS)) -> null
            isReturn -> if (firm.lines && missingDue(request, sentOn, today)) ReturnNoticeKeys.MISSING else null
            !firm.general -> null
            cadence.due(sentOn, request.data.path(RequestKind.AUTO_REMINDERS).asInt(0), today) -> RequestItemService.REMINDER_KEY
            else -> null
        }
    }

    /** A return's request: every [ReturnReminderPorts.missingEveryDays] days from `sentOn`, counted from the last one. */
    private fun missingDue(
        request: StoredRecord,
        sentOn: LocalDate,
        today: LocalDate,
    ): Boolean {
        val every = returns!!.missingEveryDays.toLong()
        val last =
            request.data
                .path(RequestKind.LAST_REMINDER_ON)
                .asText(null)
                ?.let(LocalDate::parse)
        return !today.isBefore((last ?: sentOn).plusDays(every))
    }

    /** A firm of the sweep and which of the two flags it has on. */
    private data class FirmFlags(
        val id: UUID,
        val general: Boolean,
        val lines: Boolean,
    )
}
