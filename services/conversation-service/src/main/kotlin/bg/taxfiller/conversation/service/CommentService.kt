package bg.taxfiller.conversation.service

import bg.taxfiller.conversation.entity.CommentRow
import bg.taxfiller.conversation.event.ConversationEventRecorder
import bg.taxfiller.conversation.event.NotifyCommand
import bg.taxfiller.conversation.model.Caller
import bg.taxfiller.conversation.model.CommentChange
import bg.taxfiller.conversation.model.CommentPageView
import bg.taxfiller.conversation.model.CommentView
import bg.taxfiller.conversation.model.ConversationPermissions
import bg.taxfiller.conversation.model.MentionNotAllowedException
import bg.taxfiller.conversation.model.NewComment
import bg.taxfiller.conversation.model.ReadableRecord
import bg.taxfiller.conversation.model.RecordQuery
import bg.taxfiller.conversation.model.RecordReads
import bg.taxfiller.conversation.model.RecordReference
import bg.taxfiller.conversation.model.StoredComment
import bg.taxfiller.conversation.model.ValidationFailedException
import bg.taxfiller.conversation.repository.CommentStore
import bg.taxfiller.conversation.repository.MemberDirectory
import bg.taxfiller.messaging.RecipientAudience
import bg.taxfiller.records.ActivityLog
import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.IdempotencyStore
import bg.taxfiller.records.IfMatch
import bg.taxfiller.records.RecordRef
import bg.taxfiller.records.StoredAnswer
import bg.taxfiller.security.authz.Permission
import bg.taxfiller.security.authz.Resource
import bg.taxfiller.web.ForbiddenException
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.authz.PermissionGuard
import com.fasterxml.jackson.databind.ObjectMapper
import java.time.Clock
import java.util.Base64
import java.util.UUID

/** Where comments live and who they may mention: the rows, the member directory, the record owners, keys and history. */
data class CommentPorts(
    val comments: CommentStore,
    val members: MemberDirectory,
    val reads: RecordReads,
    val idempotency: IdempotencyStore,
    val activity: ActivityLog,
)

/** What a comment change does besides storing it: the seal, the events, the guard, JSON and the time. */
data class CommentEffects(
    val sealed: SealedFields,
    val events: ConversationEventRecorder,
    val guard: PermissionGuard,
    val json: ObjectMapper,
    val clock: Clock,
)

/** A create with its `Idempotency-Key`, the body as sent (for the key's hash), the comment and the caller's token. */
data class CommentCommand(
    val key: UUID,
    val requestBody: String,
    val comment: NewComment,
    val bearerToken: String?,
)

/**
 * Team comments on any record, keyed by its reference (`work:job:{id}`). Reading or writing them needs the record's
 * own read permission, asked of the service that owns it with the caller's token (404 when refused). A mention must be
 * an active member and, on a restricted client's record, one assigned to it (400 `mention_not_allowed`); each newly
 * mentioned member (not the author) is notified through `notify.requested` with ids only. Only the author edits a
 * comment; the author or a member with `firm.manage` deletes it, which erases its text and keeps a "comment deleted"
 * line. The text is sealed; history lines name fields only.
 */
class CommentService(
    private val ports: CommentPorts,
    private val effects: CommentEffects,
    private val transactions: FirmTransactions,
) {
    fun list(
        caller: Caller,
        record: String?,
        bearerToken: String?,
        page: RecordQuery,
    ): CommentPageView {
        val ref = reference(record)
        readable(caller, ref, bearerToken)
        if (page.limit !in 1..RecordQuery.MAX_LIMIT) throw ValidationFailedException("limit", "out_of_range")
        val offset = offsetOf(page.cursor)
        return transactions.inFirm(caller.firmId) {
            val rows = ports.comments.page(caller.firmId, ref.text, offset, page.limit + 1)
            val items = views(caller.firmId, rows.take(page.limit))
            CommentPageView(items, if (rows.size > page.limit) cursorOf(offset + page.limit) else null)
        }
    }

    /** Writes a comment, or answers a retry with the comment the first request made. */
    fun create(
        caller: Caller,
        command: CommentCommand,
    ): CommentView {
        val ref = reference(command.comment.record)
        val record = readable(caller, ref, command.bearerToken)
        return transactions.inFirm(caller.firmId) {
            val previous = ports.idempotency.previous(caller.firmId, command.key, command.requestBody)
            if (previous != null) {
                val id =
                    UUID.fromString(
                        effects.json
                            .readTree(previous.body)
                            .path(ID)
                            .asText(),
                    )
                views(caller.firmId, listOfNotNull(ports.comments.find(caller.firmId, id))).firstOrNull() ?: throw NotFoundException()
            } else {
                val view = insert(caller, ref, record, command.comment)
                val answer = StoredAnswer(CREATED, effects.json.writeValueAsString(mapOf(ID to view.comment.id)))
                ports.idempotency.remember(caller.firmId, command.key, command.requestBody, answer)
                view
            }
        }
    }

    /** The author's edit at the version read (`If-Match`): a new text, new mentions (the new ones are notified). */
    fun edit(
        caller: Caller,
        id: UUID,
        ifMatch: String?,
        change: CommentChange,
    ): CommentView =
        transactions.inFirm(caller.firmId) {
            val current = locked(caller, id, ifMatch)
            if (current.authorId != caller.sub) throw ForbiddenException(PERMISSION_MISSING)
            val body = opened(current)
            val mentions = change.mentions?.distinct() ?: current.mentions
            requireMentionable(caller, current.clientId, mentions)
            val changes =
                listOfNotNull(
                    BODY.takeIf { change.body != null && change.body != body },
                    MENTIONS.takeIf {
                        mentions !=
                            current.mentions
                    },
                )
            if (changes.isEmpty()) return@inFirm CommentView(toModel(current), body)
            val now = effects.clock.instant()
            val updated = current.copy(mentions = mentions, version = current.version + 1, editedAt = now)
            ports.comments.update(updated)
            if (BODY in changes) effects.sealed.sealAs(TYPE, caller.firmId, id, mapOf(BODY to change.body))
            ports.activity.add(RecordRef(caller.firmId, TYPE, id), HistoryLine(now, caller.actorId, HistoryKind.EDITED, changes = changes))
            notify(caller, updated, mentions - current.mentions.toSet())
            CommentView(toModel(updated), change.body ?: body)
        }

    /** The author's or a `firm.manage` member's delete at the version read: the text is erased, the line stays. */
    fun delete(
        caller: Caller,
        id: UUID,
        ifMatch: String?,
    ) {
        transactions.inFirm(caller.firmId) {
            val current = locked(caller, id, ifMatch)
            if (current.authorId != caller.sub && !mayManage(caller, current)) throw ForbiddenException(PERMISSION_MISSING)
            val now = effects.clock.instant()
            ports.comments.update(current.copy(version = current.version + 1, deletedAt = now))
            effects.sealed.erase(TYPE, caller.firmId, id)
            ports.activity.add(RecordRef(caller.firmId, TYPE, id), HistoryLine(now, caller.actorId, HistoryKind.DELETED))
        }
    }

    private fun insert(
        caller: Caller,
        ref: RecordReference,
        record: ReadableRecord,
        comment: NewComment,
    ): CommentView {
        val mentions = comment.mentions.distinct()
        requireMentionable(caller, record.clientId, mentions)
        val now = effects.clock.instant()
        val row = CommentRow(UUID.randomUUID(), caller.firmId, ref.text, record.clientId, caller.sub, mentions, 1, now, null, null)
        ports.comments.insert(row)
        effects.sealed.sealAs(TYPE, caller.firmId, row.id, mapOf(BODY to comment.body))
        ports.activity.add(RecordRef(caller.firmId, TYPE, row.id), HistoryLine(now, caller.actorId, HistoryKind.CREATED))
        notify(caller, row, mentions)
        return CommentView(toModel(row), comment.body)
    }

    private fun requireMentionable(
        caller: Caller,
        clientId: UUID?,
        mentions: List<String>,
    ) {
        if (mentions.isEmpty()) return
        val active = ports.members.active(caller.firmId, mentions)
        val assigned = clientId?.let { ports.members.restrictedTo(caller.firmId, it) }
        val refused =
            mentions.indices.filter { i -> mentions[i] !in active || (assigned != null && mentions[i] !in assigned) }
        if (refused.isNotEmpty()) throw MentionNotAllowedException(refused.map { "$MENTIONS[$it]" })
    }

    /** `notify.requested` for each of [mentioned] but the author, by event key `conversation.mention`, ids only. */
    private fun notify(
        caller: Caller,
        comment: CommentRow,
        mentioned: List<String>,
    ) {
        val recipients = mentioned.filter { it != comment.authorId }
        if (recipients.isEmpty()) return
        val refs = mapOf("commentId" to comment.id.toString(), "record" to comment.record)
        effects.events.notifyRequested(
            caller.eventActorId,
            NotifyCommand(caller.firmId, MENTION_EVENT, recipients, refs, RecipientAudience.MEMBER),
        )
    }

    private fun readable(
        caller: Caller,
        ref: RecordReference,
        bearerToken: String?,
    ): ReadableRecord = ports.reads.readable(caller, ref, bearerToken) ?: throw NotFoundException()

    private fun reference(text: String?): RecordReference {
        if (text.isNullOrBlank()) throw ValidationFailedException(RECORD, "required")
        return RecordReference.parse(text) ?: throw ValidationFailedException(RECORD, "invalid")
    }

    /** The live comment [id], locked, at the version read; a deleted one is gone (404). */
    private fun locked(
        caller: Caller,
        id: UUID,
        ifMatch: String?,
    ): CommentRow {
        val current = ports.comments.findForUpdate(caller.firmId, id)?.takeIf { it.deletedAt == null } ?: throw NotFoundException()
        IfMatch.require(ifMatch, current.version)
        return current
    }

    private fun mayManage(
        caller: Caller,
        comment: CommentRow,
    ): Boolean {
        val principal = caller.principal ?: return false
        val resource =
            Resource(TYPE, comment.id.toString(), owner = null, firm = comment.firmId.toString(), client = comment.clientId?.toString())
        return effects.guard.allows(principal, Permission.fromKey(ConversationPermissions.FIRM_MANAGE)!!, resource)
    }

    private fun opened(comment: CommentRow): String =
        effects.sealed
            .open(TYPE, comment.firmId, listOf(comment.id))[comment.id]
            ?.path(BODY)
            ?.asText("")
            .orEmpty()

    private fun views(
        firmId: UUID,
        rows: List<CommentRow>,
    ): List<CommentView> {
        val bodies = effects.sealed.open(TYPE, firmId, rows.filter { it.deletedAt == null }.map { it.id })
        return rows.map { CommentView(toModel(it), bodies[it.id]?.path(BODY)?.asText("").orEmpty()) }
    }

    private fun toModel(row: CommentRow): StoredComment =
        StoredComment(
            row.id,
            row.firmId,
            row.record,
            row.clientId,
            row.authorId,
            row.mentions,
            row.version,
            row.createdAt,
            row.editedAt,
            row.deletedAt,
        )

    private fun offsetOf(cursor: String?): Int {
        if (cursor == null) return 0
        val decoded = runCatching { String(Base64.getUrlDecoder().decode(cursor)) }.getOrNull()
        return decoded
            ?.takeIf { it.startsWith(CURSOR_PREFIX) }
            ?.removePrefix(CURSOR_PREFIX)
            ?.toIntOrNull()
            ?.takeIf { it >= 0 }
            ?: throw ValidationFailedException("cursor", "invalid")
    }

    private fun cursorOf(offset: Int): String =
        Base64.getUrlEncoder().withoutPadding().encodeToString("$CURSOR_PREFIX$offset".toByteArray())

    companion object {
        /** The record type of comments in history lines, the seal and `@Requires`. */
        const val TYPE = "comment"
        const val MENTION_EVENT = "conversation.mention"
        private const val CREATED = 201
        private const val ID = "id"
        private const val BODY = "body"
        private const val MENTIONS = "mentions"
        private const val RECORD = "record"
        private const val CURSOR_PREFIX = "o:"
        private const val PERMISSION_MISSING = "permission_missing"
    }
}
