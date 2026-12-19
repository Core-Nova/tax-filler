package bg.taxfiller.conversation.service

import bg.taxfiller.conversation.dto.AwayNotice
import bg.taxfiller.conversation.dto.ConversationHandBack
import bg.taxfiller.conversation.dto.ConversationHandBackResponse
import bg.taxfiller.conversation.event.ConversationEventRecorder
import bg.taxfiller.conversation.model.Caller
import bg.taxfiller.conversation.model.FeatureFlags
import bg.taxfiller.conversation.model.InboundMessage
import bg.taxfiller.conversation.model.MailSender
import bg.taxfiller.conversation.model.MailUnavailableException
import bg.taxfiller.conversation.model.MailboxKind
import bg.taxfiller.conversation.model.OutgoingMail
import bg.taxfiller.conversation.model.StoredRecord
import bg.taxfiller.conversation.model.TriageItemKind
import bg.taxfiller.conversation.repository.AbsenceCoverStore
import bg.taxfiller.conversation.repository.AbsenceOn
import bg.taxfiller.records.AbsenceCover
import bg.taxfiller.records.AbsenceProjection
import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.MergePatch
import bg.taxfiller.records.RecordRef
import com.fasterxml.jackson.databind.ObjectMapper
import org.slf4j.LoggerFactory
import java.time.Instant
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.UUID

/** The flag of this feature (AF05), read per firm; kept here because the other flag keys live in model/Ports.kt. */
object AbsenceCoverFlag {
    const val KEY = "firm.absence_cover"
}

/** Where the cover is told about what arrives for an absent member's client (called from the message and inbound paths). */
interface CoverHooks {
    /** A portal contact wrote in a client's chat: a lead who is away leaves it to the cover as a triage item. */
    fun chatReceived(
        firmId: UUID,
        thread: StoredRecord,
        message: StoredRecord,
    )

    /** Inbound mail made [MailArrival.item]: for a client whose lead is away it goes to the cover, and the sender gets one auto-reply. */
    fun mailReceived(arrival: MailArrival)
}

/** What the inbound path hands over after it made the message and its triage item. */
class MailArrival(
    val mailbox: StoredRecord,
    val thread: StoredRecord,
    val item: StoredRecord,
    val mail: InboundMessage,
)

/** What decides whether and to whom a message is routed: the lead and absence tables, the projection and the flag. */
data class CoverLookup(
    val store: AbsenceCoverStore,
    val absences: AbsenceProjection,
    val flags: FeatureFlags,
)

/** What absence cover works with besides the record core. */
data class AbsenceCoverPorts(
    val lookup: CoverLookup,
    val events: ConversationEventRecorder,
    val mail: AutoReplyMail,
    val access: ThreadAccess,
    val json: ObjectMapper,
) {
    val store: AbsenceCoverStore get() = lookup.store
    val absences: AbsenceProjection get() = lookup.absences
    val flags: FeatureFlags get() = lookup.flags
}

/** How the auto-reply is handed over: the sender and the Message-ID domain. */
class AutoReplyMail(
    val sender: MailSender,
    val messageIdDomain: String,
)

/**
 * Who a client's new message goes to: [lead] is away on [absence] (null: the lead left the firm or may no longer take
 * the client, AF04), [cover] takes it (null: nobody may).
 */
internal class CoverRoute(
    val lead: String,
    val cover: String?,
    val absence: AbsenceOn?,
)

/**
 * Absence and cover for conversations (AF05, flag `firm.absence_cover`, read per firm). The client's lead (practice's
 * assignment) is the member the client deals with. While the lead is away: a portal contact's chat message becomes a
 * triage item for the cover (`assigned`, `coveredFor` the lead, so the existing list filter and the hand-back find it),
 * inbound mail in a thread filed to the client is assigned to the cover the same way, and the sender of that mail gets
 * one e-mail auto-reply per thread and absence. The cover is libs/records' `AbsenceCover` rule (one source with
 * work-service). The client sees [awayFor]. Nothing here stores or sends a name, a subject of the firm or a message text.
 */
class AbsenceCoverService(
    core: RecordCore,
    private val ports: AbsenceCoverPorts,
) : CoverHooks {
    private val store = core.store
    private val transactions = core.transactions
    private val clock = core.clock

    private fun on(firmId: UUID): Boolean = ports.flags.enabled(AbsenceCoverFlag.KEY, firmId.toString(), emptySet())

    /**
     * The route of [clientId]'s new messages, or null when its lead takes them. The absence's cover comes first; when
     * there is none who may take the client, or the lead left the firm (AF04), the client group's backup takes them if
     * they are active, may see the client and are not away themselves.
     */
    private fun routeOf(
        firmId: UUID,
        clientId: UUID?,
        now: Instant,
    ): CoverRoute? {
        if (clientId == null || !on(firmId)) return null
        val lead = ports.store.leadOf(firmId, clientId) ?: return null
        val absence = ports.store.absenceOn(firmId, lead, AbsenceCover.dayOf(now))
        if (absence == null && ports.absences.mayTake(firmId, lead, clientId)) return null
        val cover = absence?.let { ports.absences.coverFor(firmId, lead, clientId, now) }
        return CoverRoute(lead, cover ?: backupOf(firmId, clientId, lead, now), absence)
    }

    private fun backupOf(
        firmId: UUID,
        clientId: UUID,
        lead: String,
        now: Instant,
    ): String? =
        ports.store
            .backupOf(firmId, clientId)
            ?.takeIf { it != lead && ports.absences.available(firmId, it, clientId, now) }

    /** Whether the lead of [clientId] is away today, for a caller who may read the client's chat. */
    fun awayFor(
        caller: Caller,
        clientId: UUID,
    ): AwayNotice =
        transactions.inFirm(caller.firmId) {
            ports.access.requireClient(caller, clientId, write = false)
            val route = routeOf(caller.firmId, clientId, clock.instant())
            val absence = route?.absence
            if (route == null || absence == null) {
                AwayNotice(away = false)
            } else {
                AwayNotice(true, UUID.fromString(route.lead), route.cover?.let(UUID::fromString), absence.to)
            }
        }

    override fun chatReceived(
        firmId: UUID,
        thread: StoredRecord,
        message: StoredRecord,
    ) {
        val now = clock.instant()
        val cover = routeOf(firmId, thread.clientId, now)?.takeIf { it.cover != null } ?: return
        val data =
            ports.json
                .createObjectNode()
                .put(TriageItemKind.THREAD_ID, thread.id.toString())
                .put("messageId", message.id.toString())
                .put("receivedAt", now.toString())
                .put("attachmentCount", 0)
                .put(TriageItemKind.PRIORITY, "normal")
                .put(TriageItemKind.CLIENT_ID, thread.clientId.toString())
                .put(TriageItemKind.ASSIGNEE_ID, cover.cover)
                .put(TriageItemKind.COVERED_FOR, cover.lead)
        val item = StoredRecord(UUID.randomUUID(), firmId, thread.clientId, 1, TriageItemKind.ASSIGNED, data, now, now)
        store.writer.insert(TriageItemKind.table, store.rows.toRow(item))
        store.activity.add(RecordRef(firmId, TriageItemKind.type, item.id), HistoryLine(now, SYSTEM, HistoryKind.CREATED))
        ports.events.triageItemCreated(null, firmId, item.id, CHAT)
        ports.events.triageItemChanged(null, factsOf(item))
    }

    override fun mailReceived(arrival: MailArrival) {
        val firmId = arrival.item.firmId
        val now = clock.instant()
        val route = routeOf(firmId, arrival.thread.clientId, now) ?: return
        if (route.cover != null) assign(arrival.item, route, now)
        route.absence?.let { autoReply(arrival, it, route.cover != null, now) }
    }

    private fun assign(
        item: StoredRecord,
        route: CoverRoute,
        now: Instant,
    ) {
        val data =
            item.data
                .deepCopy()
                .put(TriageItemKind.ASSIGNEE_ID, route.cover)
                .put(TriageItemKind.COVERED_FOR, route.lead)
        val move = TriageItemKind.system.move(item.status, TriageItemKind.ASSIGNED, Unit)
        val assigned = item.copy(version = item.version + 1, status = move.to, data = data, updatedAt = now)
        store.writer.update(TriageItemKind.table, store.rows.toRow(assigned))
        val line =
            HistoryLine(
                now,
                SYSTEM,
                HistoryKind.TRANSITION,
                from = item.status,
                to = assigned.status,
                changes = MergePatch.changedFields(item.data, data),
            )
        store.activity.add(RecordRef(item.firmId, TriageItemKind.type, item.id), line)
        ports.events.triageItemChanged(null, factsOf(assigned))
    }

    /** One auto-reply per thread and absence: the claim comes first, a refused hand-over gives it back. */
    private fun autoReply(
        arrival: MailArrival,
        absence: AbsenceOn,
        covered: Boolean,
        now: Instant,
    ) {
        val firmId = arrival.item.firmId
        val to = arrival.mail.from.trim()
        val from =
            arrival.mailbox.data
                .path(MailboxKind.ADDRESS)
                .asText("")
        if (from.isBlank() || !to.contains('@') || machineAddress(to)) return
        if (!ports.store.claimNotice(firmId, arrival.thread.id, absence.absenceId, now)) return
        val reply =
            OutgoingMail(
                messageId = "<away-${UUID.randomUUID()}@${ports.mail.messageIdDomain}>",
                from = from,
                to = listOf(to),
                cc = emptyList(),
                subject = subjectOf(arrival.mail.subject),
                body = awayText(absence.to, covered),
                inReplyTo = arrival.mail.providerMessageId,
            )
        try {
            ports.mail.sender.send(reply)
        } catch (_: MailUnavailableException) {
            ports.store.releaseNotice(firmId, arrival.thread.id, absence.absenceId)
            log.warn("absence auto-reply not sent firm={} thread={}", firmId, arrival.thread.id)
        }
    }

    /**
     * What the returning member finds: what the cover took of the inbox during their latest absence that ended within
     * [WINDOW_DAYS]; null when there was none or the flag is off.
     */
    fun handBack(caller: Caller): ConversationHandBackResponse =
        transactions.inFirm(caller.firmId) {
            if (!on(caller.firmId)) return@inFirm ConversationHandBackResponse(null)
            val now = clock.instant()
            val day = AbsenceCover.dayOf(now)
            val ended = ports.store.lastEnded(caller.firmId, caller.sub, day, day.minusDays(WINDOW_DAYS))
            if (ended == null) return@inFirm ConversationHandBackResponse(null)
            val since = ended.from.atStartOfDay(AbsenceCover.FIRM_ZONE).toInstant()
            val items = ports.store.handled(caller.firmId, caller.sub, since)
            ConversationHandBackResponse(
                ConversationHandBack(
                    from = ended.from,
                    to = ended.to,
                    coverId = ended.coverSub?.let(UUID::fromString),
                    triageItemIds = items.map { it.id },
                    threadIds = items.mapNotNull { it.threadId }.distinct(),
                    itemsDone = items.count { it.status == TriageItemKind.DONE },
                    itemsOpen = items.count { it.status != TriageItemKind.DONE },
                ),
            )
        }

    private fun subjectOf(subject: String?): String {
        val clean =
            subject
                ?.trim()
                .orEmpty()
                .replace(Regex("[\\r\\n]+"), " ")
                .take(SUBJECT_MAX)
        return if (clean.isBlank()) "Автоматичен отговор / Automatic reply" else "Re: $clean"
    }

    private fun machineAddress(address: String): Boolean {
        val local = address.substringBefore('@').substringAfterLast('<').lowercase()
        return local in MACHINE_SENDERS || local.startsWith("no-reply") || local.startsWith("noreply")
    }

    companion object {
        /** How long after an absence the summary is still offered. */
        const val WINDOW_DAYS = 14L
        private const val SYSTEM = "system"
        private const val CHAT = "chat"
        private const val SUBJECT_MAX = 200
        private val MACHINE_SENDERS = setOf("mailer-daemon", "postmaster", "bounce", "bounces")
        private val DATE = DateTimeFormatter.ofPattern("dd.MM.yyyy")
        private val log = LoggerFactory.getLogger(AbsenceCoverService::class.java)

        /** The auto-reply text, in Bulgarian and English, with the last day away and no name or personal data. */
        fun awayText(
            until: LocalDate,
            covered: Boolean,
        ): String {
            val date = until.format(DATE)
            val bg = if (covered) "Колега ще отговори на съобщението ви." else "Ще ви отговорим при завръщането."
            val en = if (covered) "A colleague will reply to your message." else "We will reply when back."
            return "Вашият счетоводител отсъства до $date. $bg\n\nYour accountant is away until $date. $en\n"
        }
    }
}
