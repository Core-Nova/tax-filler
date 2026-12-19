package bg.taxfiller.conversation.service

import bg.taxfiller.conversation.model.Caller
import bg.taxfiller.conversation.model.MailKind
import bg.taxfiller.conversation.model.MailUnavailableException
import bg.taxfiller.conversation.model.MessageKind
import bg.taxfiller.conversation.model.RecordFieldNames
import bg.taxfiller.conversation.model.RecordView
import bg.taxfiller.conversation.model.StoredRecord
import bg.taxfiller.conversation.model.ThreadKind
import bg.taxfiller.conversation.model.ValidationFailedException
import bg.taxfiller.conversation.repository.MailScheduleReader
import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.IfMatch
import bg.taxfiller.records.RecordRef
import bg.taxfiller.web.NotFoundException
import com.fasterxml.jackson.databind.ObjectMapper
import java.time.Instant
import java.util.UUID

/** What sending needs besides the record core: the delivery, the thread counters, the schedule's read and JSON. */
data class MailSendParts(
    val delivery: MailDelivery,
    val counters: ThreadCounters,
    val schedule: MailScheduleReader,
    val json: ObjectMapper,
    val inbox: InboxHooks,
)

/**
 * `POST /v1/mail/{id}/send`: a draft (or a scheduled mail) goes out now, or waits for `sendAt` (`scheduled`, checked
 * now so a mail that cannot go out is refused at once). Sending moves it to `sent` with `sentAt`, which locks it
 * (`mail_sent`); a reply (`threadId`) also lands in its thread as a `sent` e-mail message. The mail is handed to the
 * mail server last in the transaction: when the server refuses, nothing changed (503 `mail_unavailable`). The schedule
 * sweep sends due mail as the system; a mail that can no longer go out (its mailbox paused) goes back to `draft` with
 * the field and code as the history note, and one the server refuses stays scheduled for the next pass.
 */
class MailSendService(
    core: RecordCore,
    private val parts: MailSendParts,
) {
    private val store = core.store
    private val transactions = core.transactions
    private val views = core.views
    private val sealed = core.sealed
    private val clock = core.clock

    fun send(
        caller: Caller,
        id: UUID,
        ifMatch: String?,
        sendAt: Instant?,
    ): RecordView =
        transactions.inFirm(caller.firmId) {
            val current =
                store.reader.findForUpdate(MailKind.table, caller.firmId, id)?.let(store.rows::toModel) ?: throw NotFoundException()
            IfMatch.require(ifMatch, current.version)
            views.requireUnlocked(MailKind, current)
            val now = clock.instant()
            val updated =
                if (sendAt == null) {
                    sendNow(caller, current, now)
                } else {
                    if (!sendAt.isAfter(now)) throw ValidationFailedException(SEND_AT_INPUT, "not_in_future")
                    parts.delivery
                        .problems(current)
                        .takeIf { it.isNotEmpty() }
                        ?.let { throw ValidationFailedException(it) }
                    schedule(caller, current, sendAt, now)
                }
            views.view(MailKind, caller, updated)
        }

    /** One pass of the schedule sweep over at most [batchSize] due mails; returns how many went out. */
    fun runSchedule(batchSize: Int): Int {
        val now = clock.instant()
        val due = transactions.withoutFirm { parts.schedule.due(now, batchSize) }
        return due.count { (firmId, id) ->
            try {
                transactions.inFirm(firmId) { sendDue(firmId, id, now) }
            } catch (_: MailUnavailableException) {
                false
            }
        }
    }

    private fun sendDue(
        firmId: UUID,
        id: UUID,
        now: Instant,
    ): Boolean {
        val mail = store.reader.findForUpdate(MailKind.table, firmId, id)?.let(store.rows::toModel) ?: return false
        val at = mail.data.path(MailKind.SEND_AT).asText("")
        if (mail.status != MailKind.SCHEDULED || at.isEmpty() || Instant.parse(at).isAfter(now)) return false
        val system = Caller.system(firmId)
        val problems = parts.delivery.problems(mail)
        if (problems.isEmpty()) {
            sendNow(system, mail, now)
            return true
        }
        val data = mail.data.deepCopy().apply { remove(MailKind.SEND_AT) }
        val move = MailKind.sending.move(mail.status, MailKind.DRAFT, Unit)
        val back = mail.copy(version = mail.version + 1, status = move.to, data = data, updatedAt = now)
        store.writer.update(MailKind.table, store.rows.toRow(back))
        val note = "not_sent: " + problems.joinToString(", ") { "${it.field} ${it.code}" }
        store.activity.add(
            RecordRef(firmId, MailKind.type, id),
            HistoryLine(
                now,
                system.actorId,
                HistoryKind.TRANSITION,
                from = mail.status,
                to = MailKind.DRAFT,
                changes = listOf(MailKind.SEND_AT),
                note = note,
            ),
        )
        return false
    }

    private fun schedule(
        caller: Caller,
        current: StoredRecord,
        sendAt: Instant,
        now: Instant,
    ): StoredRecord {
        val data = current.data.deepCopy().put(MailKind.SEND_AT, sendAt.toString())
        val move = MailKind.sending.move(current.status, MailKind.SCHEDULED, Unit)
        val updated = current.copy(version = current.version + 1, status = move.to, data = data, updatedAt = now)
        store.writer.update(MailKind.table, store.rows.toRow(updated))
        history(caller, current, updated, listOf(MailKind.SEND_AT), now)
        return updated
    }

    private fun sendNow(
        caller: Caller,
        current: StoredRecord,
        now: Instant,
    ): StoredRecord {
        val data = current.data.deepCopy().put(MailKind.SENT_AT, now.toString())
        val changes = listOfNotNull(MailKind.SEND_AT.takeIf { data.has(it) }, MailKind.SENT_AT)
        data.remove(MailKind.SEND_AT)
        val move = MailKind.sending.move(current.status, MailKind.SENT, Unit)
        val updated = current.copy(version = current.version + 1, status = move.to, data = data, updatedAt = now)
        store.writer.update(MailKind.table, store.rows.toRow(updated))
        history(caller, current, updated, changes, now)
        uuidIn(data, MailKind.THREAD_ID)?.let { replyInThread(caller, updated, it, now) }
        parts.delivery.deliver(updated)
        return updated
    }

    /** The sent reply as a `sent` e-mail message of its thread (body sealed, the thread's counters moved). */
    private fun replyInThread(
        caller: Caller,
        mail: StoredRecord,
        threadId: UUID,
        now: Instant,
    ) {
        val thread = store.reader.findForUpdate(ThreadKind.table, mail.firmId, threadId)?.let(store.rows::toModel) ?: return
        val data =
            parts.json
                .createObjectNode()
                .put(RecordFieldNames.THREAD_ID, threadId.toString())
                .put(MessageKind.DIRECTION, "out")
                .put(ThreadKind.CHANNEL, ThreadKind.EMAIL)
                .put(MessageKind.AUTHOR_KIND, "member")
                .put(MessageKind.AUTHOR_ID, mail.data.path(MailKind.AUTHOR_ID).asText(caller.sub))
                .put(MessageKind.SENT_AT, now.toString())
        val message = StoredRecord(UUID.randomUUID(), mail.firmId, thread.clientId, 1, MessageKind.SENT, data, now, now)
        store.writer.insert(MessageKind.table, store.rows.toRow(message))
        val body =
            sealed
                .reveal(MailKind, listOf(mail))
                .first()
                .data
                .path(MailKind.BODY)
                .asText()
        sealed.seal(MessageKind, mail.firmId, message.id, mapOf(MessageKind.BODY to body))
        store.activity.add(RecordRef(mail.firmId, MessageKind.type, message.id), HistoryLine(now, caller.actorId, HistoryKind.CREATED))
        parts.counters.messageAdded(caller, thread, now, unread = false)
        parts.inbox.memberReplied(mail.firmId, threadId, mail.data.path(MailKind.AUTHOR_ID).asText(caller.sub), now)
    }

    private fun history(
        caller: Caller,
        before: StoredRecord,
        after: StoredRecord,
        changes: List<String>,
        now: Instant,
    ) {
        val line =
            if (before.status != after.status) {
                HistoryLine(now, caller.actorId, HistoryKind.TRANSITION, from = before.status, to = after.status, changes = changes)
            } else {
                HistoryLine(now, caller.actorId, HistoryKind.EDITED, changes = changes)
            }
        store.activity.add(RecordRef(caller.firmId, MailKind.type, after.id), line)
    }

    private companion object {
        const val SEND_AT_INPUT = "sendAt"
    }
}
