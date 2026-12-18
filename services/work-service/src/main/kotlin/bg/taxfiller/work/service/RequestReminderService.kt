package bg.taxfiller.work.service

import bg.taxfiller.records.AbsenceCover
import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.FeatureFlags
import bg.taxfiller.work.model.RequestKind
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

/**
 * Scheduled reminders for open document requests (AF09, flag `firm.document_requests`, read per firm). [sweep] reminds
 * the portal contacts of each request that has reached its next day in the cadence, through [RequestItemService.remind]
 * (the same `notify.requested`, so quiet hours and channels are notification-service's). A request stops being
 * reminded when it is complete or cancelled (not open), and a client group is reminded once a day: a second open
 * request of the group waits for tomorrow, as does one nudged by hand today.
 */
class RequestReminderService(
    core: RecordCore,
    private val store: RequestReminderStore,
    private val items: RequestItemService,
    private val flags: FeatureFlags,
    private val cadence: ReminderCadence,
) {
    private val transactions = core.transactions
    private val rows = core.store.rows
    private val clock = core.clock

    /** One pass over every firm with an open request; returns how many requests were reminded. */
    fun sweep(): Int {
        val today = LocalDate.ofInstant(clock.instant(), AbsenceCover.FIRM_ZONE)
        val firms = transactions.withoutFirm { store.firmsWithOpenRequests() }
        return firms
            .filter { flags.enabled(FeatureFlags.DOCUMENT_REQUESTS, it.toString(), emptySet()) }
            .sumOf { firm -> transactions.inFirm(firm) { remindFirm(firm, today) } }
    }

    private fun remindFirm(
        firmId: UUID,
        today: LocalDate,
    ): Int {
        val open = store.openRequests(firmId).map(rows::toModel)
        val reminded =
            open
                .filter { it.data.path(RequestKind.LAST_REMINDER_ON).asText("") == today.toString() }
                .mapNotNull { it.clientId }
                .toMutableSet()
        return open.count { request ->
            val client = request.clientId
            val go = client != null && client !in reminded && due(request, today)
            if (go) {
                items.remind(Caller.system(firmId), request.id, scheduled = true)
                reminded.add(client!!)
            }
            go
        }
    }

    private fun due(
        request: StoredRecord,
        today: LocalDate,
    ): Boolean {
        val sentOn =
            request.data
                .path(RequestKind.SENT_ON)
                .asText(null)
                ?.let(LocalDate::parse) ?: return false
        return cadence.due(sentOn, request.data.path(RequestKind.AUTO_REMINDERS).asInt(0), today)
    }
}
