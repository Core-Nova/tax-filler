package bg.taxfiller.conversation.service

import bg.taxfiller.conversation.event.ConversationEventRecorder
import bg.taxfiller.conversation.event.MessageFacts
import bg.taxfiller.conversation.model.Caller
import bg.taxfiller.conversation.model.MailKind
import bg.taxfiller.conversation.model.MailUnavailableException
import bg.taxfiller.conversation.model.MessageKind
import bg.taxfiller.conversation.model.RecordFieldNames
import bg.taxfiller.conversation.model.RecordView
import bg.taxfiller.conversation.model.SendNeedsCheckException
import bg.taxfiller.conversation.model.StoredRecord
import bg.taxfiller.conversation.model.ThreadKind
import bg.taxfiller.conversation.model.ValidationFailedException
import bg.taxfiller.conversation.repository.ClaimState
import bg.taxfiller.conversation.repository.MailScheduleReader
import bg.taxfiller.conversation.repository.MailSendClaims
import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.IfMatch
import bg.taxfiller.records.RecordRef
import bg.taxfiller.web.NotFoundException
import com.fasterxml.jackson.databind.ObjectMapper
import java.time.Instant
import java.util.UUID

/**
 * What sending needs besides the record core: the delivery, the claims, the thread counters, the schedule's read, JSON,
 * and the hooks: the inbox and (AF26) the events, for `conversation.reply.sent.v1` when a reply lands in its thread.
 */
data class MailSendParts(
    val delivery: MailDelivery,
    val counters: ThreadCounters,
    val stores: MailSendStores,
    val json: ObjectMapper,
    val hooks: MailSendHooks,
) {
    val schedule: MailScheduleReader get() = stores.schedule
    val claims: MailSendClaims get() = stores.claims
    val inbox: InboxHooks get() = hooks.inbox
    val events: ConversationEventRecorder get() = hooks.events
}

/** Who hears that a reply landed in its thread: the inbox (first-reply clock) and the events (AF26). */
data class MailSendHooks(
    val inbox: InboxHooks,
    val events: ConversationEventRecorder,
)

/** What sending reads and writes besides records: the schedule's due mail and the send claims. */
data class MailSendStores(
    val schedule: MailScheduleReader,
    val claims: MailSendClaims,
)

/** Where `send` stands after its first transaction: answered, or a mail to hand over (or, already accepted, to finish). */
private sealed interface SendStep {
    data class Answered(
        val view: RecordView,
    ) : SendStep

    data class Claimed(
        val mail: StoredRecord,
    ) : SendStep

    data class Accepted(
        val mail: StoredRecord,
    ) : SendStep
}

/**
 * `POST /v1/mail/{id}/send`: a draft (or a scheduled mail) goes out now, or waits for `sendAt` (`scheduled`, checked
 * now so a mail that cannot go out is refused at once). Sending moves it to `sent` with `sentAt`, which locks it
 * (`mail_sent`); a reply (`threadId`) also lands in its thread as a `sent` e-mail message.
 *
 * The hand-over to the mail server is never inside a transaction that can still roll back and forget it. In order:
 * (1) one transaction claims the mail: status `send_check` and a `mail_send_claim` row, committed; (2) the mail is handed
 * over; (3) a small transaction records that the server accepted it (claim `accepted`) with the provider id; (4) the
 * finishing transaction writes `sent`, the history, the reply in its thread and settles the claim. When the server
 * refuses before accepting (503 `mail_unavailable`, or the mailbox stopped being live), the claim is released and the
 * mail goes back to where it was, so a normal retry works. Any other failure leaves the claim: `send_check` with a claim
 * `claimed` means the outcome is unknown, so neither `send` nor the sweep hands it over again (409 `send_needs_check`);
 * a member decides with `confirm_sent` or `confirm_not_sent` (the moves of [MailKind]). With the claim `accepted`, a
 * repeated `send` only finishes. The schedule sweep sends due mail as the system the same way (row lock and the status
 * keep two replicas apart); a mail that can no longer go out (its mailbox paused) goes back to `draft` with the field
 * and code as the history note, and one the server refuses stays scheduled for the next pass.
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
        when (val step = transactions.inFirm(caller.firmId) { begin(caller, id, ifMatch, sendAt) }) {
            is SendStep.Answered -> step.view
            is SendStep.Claimed -> complete(caller, step.mail, accepted = false)
            is SendStep.Accepted -> complete(caller, step.mail, accepted = true)
        }

    private fun begin(
        caller: Caller,
        id: UUID,
        ifMatch: String?,
        sendAt: Instant?,
    ): SendStep {
        val current =
            store.reader.findForUpdate(MailKind.table, caller.firmId, id)?.let(store.rows::toModel) ?: throw NotFoundException()
        IfMatch.require(ifMatch, current.version)
        if (current.status == MailKind.SEND_CHECK) return resume(current)
        views.requireUnlocked(MailKind, current)
        val now = clock.instant()
        if (sendAt != null) {
            if (!sendAt.isAfter(now)) throw ValidationFailedException(SEND_AT_INPUT, "not_in_future")
            checkProblems(current)
            return SendStep.Answered(views.view(MailKind, caller, schedule(caller, current, sendAt, now)))
        }
        checkProblems(current)
        return SendStep.Claimed(claim(caller, current, now))
    }

    /** A repeated `send` of a mail in `send_check`: finish when the server accepted it, else it needs a member's check. */
    private fun resume(current: StoredRecord): SendStep =
        if (parts.claims.find(current.firmId, current.id)?.state == ClaimState.ACCEPTED) {
            SendStep.Accepted(current)
        } else {
            throw SendNeedsCheckException()
        }

    private fun checkProblems(mail: StoredRecord) {
        parts.delivery
            .problems(mail)
            .takeIf { it.isNotEmpty() }
            ?.let { throw ValidationFailedException(it) }
    }

    /** One pass of the schedule sweep over at most [batchSize] due mails; returns how many went out. */
    fun runSchedule(batchSize: Int): Int {
        val now = clock.instant()
        val due = transactions.withoutFirm { parts.schedule.due(now, batchSize) }
        return due.count { (firmId, id) -> sendDue(firmId, id, now) }
    }

    private fun sendDue(
        firmId: UUID,
        id: UUID,
        now: Instant,
    ): Boolean {
        val claimed = transactions.inFirm(firmId) { claimDue(firmId, id, now) } ?: return false
        return try {
            complete(Caller.system(firmId), claimed, accepted = false)
            true
        } catch (_: MailUnavailableException) {
            false
        } catch (_: ValidationFailedException) {
            false
        }
    }

    /** The due mail claimed for sending, or null when it is not due any more, or went back to a draft. */
    private fun claimDue(
        firmId: UUID,
        id: UUID,
        now: Instant,
    ): StoredRecord? {
        val mail = store.reader.findForUpdate(MailKind.table, firmId, id)?.let(store.rows::toModel) ?: return null
        val at = mail.data.path(MailKind.SEND_AT).asText("")
        if (mail.status != MailKind.SCHEDULED || at.isEmpty() || Instant.parse(at).isAfter(now)) return null
        val system = Caller.system(firmId)
        val problems = parts.delivery.problems(mail)
        if (problems.isEmpty()) return claim(system, mail, now)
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
        return null
    }

    /** Step 1: the claim row and the status `send_check`, in the transaction the caller commits before any hand-over. */
    private fun claim(
        caller: Caller,
        current: StoredRecord,
        now: Instant,
    ): StoredRecord {
        if (!parts.claims.claim(current.firmId, current.id, current.status, now)) throw SendNeedsCheckException()
        val move = MailKind.sending.move(current.status, MailKind.SEND_CHECK, Unit)
        val updated = current.copy(version = current.version + 1, status = move.to, updatedAt = now)
        store.writer.update(MailKind.table, store.rows.toRow(updated))
        history(caller, current, updated, emptyList(), now)
        return updated
    }

    /** Steps 2 to 4 for a mail already claimed (or, [accepted], only step 4). */
    private fun complete(
        caller: Caller,
        claimed: StoredRecord,
        accepted: Boolean,
    ): RecordView {
        if (!accepted) handOver(caller, claimed)
        return transactions.inFirm(caller.firmId) { finish(caller, claimed.id) }
    }

    /** Steps 2 and 3: hand over (nothing is written), release the claim when the server did not take it, else record it. */
    private fun handOver(
        caller: Caller,
        claimed: StoredRecord,
    ) {
        val providerId =
            try {
                transactions.inFirm(caller.firmId) { parts.delivery.handOver(claimed) }
            } catch (refused: MailUnavailableException) {
                release(caller, claimed.id)
                throw refused
            } catch (invalid: ValidationFailedException) {
                release(caller, claimed.id)
                throw invalid
            }
        transactions.inFirm(caller.firmId) {
            parts.claims.accepted(caller.firmId, claimed.id)
            parts.delivery.keep(claimed, providerId)
        }
    }

    /** The provider did not take the mail: the claim goes and the mail returns to where it was (a normal retry works). */
    private fun release(
        caller: Caller,
        id: UUID,
    ) {
        transactions.inFirm(caller.firmId) {
            val mail = store.reader.findForUpdate(MailKind.table, caller.firmId, id)?.let(store.rows::toModel)
            val claim = parts.claims.find(caller.firmId, id)
            if (mail != null && claim != null && mail.status == MailKind.SEND_CHECK) restore(caller, mail, claim.fromStatus)
        }
    }

    private fun restore(
        caller: Caller,
        mail: StoredRecord,
        to: String,
    ) {
        if (!parts.claims.release(caller.firmId, mail.id)) return
        val now = clock.instant()
        val move = MailKind.sending.move(mail.status, to, Unit)
        val back = mail.copy(version = mail.version + 1, status = move.to, updatedAt = now)
        store.writer.update(MailKind.table, store.rows.toRow(back))
        history(caller, mail, back, emptyList(), now)
    }

    /** Step 4: `sent`, its history line, the reply in its thread and the claim settled; a mail a member confirmed meanwhile stays. */
    private fun finish(
        caller: Caller,
        id: UUID,
    ): RecordView {
        val current =
            store.reader.findForUpdate(MailKind.table, caller.firmId, id)?.let(store.rows::toModel) ?: throw NotFoundException()
        if (current.status != MailKind.SEND_CHECK) return views.view(MailKind, caller, current)
        val now = clock.instant()
        val data = current.data.deepCopy().put(MailKind.SENT_AT, now.toString())
        val changes = listOfNotNull(MailKind.SEND_AT.takeIf { data.has(it) }, MailKind.SENT_AT)
        data.remove(MailKind.SEND_AT)
        val move = MailKind.sending.move(current.status, MailKind.SENT, Unit)
        val updated = current.copy(version = current.version + 1, status = move.to, data = data, updatedAt = now)
        store.writer.update(MailKind.table, store.rows.toRow(updated))
        history(caller, current, updated, changes, now)
        uuidIn(data, MailKind.THREAD_ID)?.let { replyInThread(caller, updated, it, now) }
        parts.claims.settled(caller.firmId, id, now)
        return views.view(MailKind, caller, updated)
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
        val author = mail.data.path(MailKind.AUTHOR_ID).asText(caller.sub)
        parts.inbox.memberReplied(mail.firmId, threadId, author, now)
        val facts = MessageFacts(mail.firmId, message.id, threadId, thread.clientId, ThreadKind.EMAIL)
        parts.events.replySent(caller.eventActorId, facts, author)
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
