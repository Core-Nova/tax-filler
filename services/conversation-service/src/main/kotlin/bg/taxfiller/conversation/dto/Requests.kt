package bg.taxfiller.conversation.dto

import com.fasterxml.jackson.annotation.JsonInclude
import jakarta.validation.Valid
import jakarta.validation.constraints.Email
import jakarta.validation.constraints.Min
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.NotEmpty
import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

// The query parameters of each list (contract `parameters`), bound from the query string. `limit` and `cursor` are
// checked by the service (400 `validation_failed`); `sort` is a field name with `-` in front for descending.

/** `GET /v1/mailboxes`. */
data class MailboxListParams(
    val status: String? = null,
    val kind: String? = null,
    val limit: Int? = null,
    val cursor: String? = null,
)

/** `GET /v1/triage-items`: `q` matches the sender's address exactly (subjects are sealed and never searched). */
data class TriageListParams(
    val status: String? = null,
    val assignee: UUID? = null,
    val client: UUID? = null,
    val entity: UUID? = null,
    val mailbox: UUID? = null,
    val coveredFor: UUID? = null,
    /** `true`: only items past the firm's first-reply time (AF37, flag `firm.inbox_tools`). */
    val overdue: Boolean? = null,
    val q: String? = null,
    val sort: String? = null,
    val limit: Int? = null,
    val cursor: String? = null,
)

/** `TransitionRequest`: the target status (one of the record's `actions`) and the fields the move asks for. */
data class TransitionRequest(
    @field:NotBlank @field:Size(max = 40) val to: String? = null,
    val input: Map<String, Any?>? = null,
)

/** `BulkRequest`: one action on up to 200 records. */
data class BulkRequest(
    @field:NotEmpty @field:Size(max = 200) val ids: List<UUID>? = null,
    @field:NotBlank @field:Size(max = 40) val action: String? = null,
    val input: Map<String, Any?>? = null,
)

@JsonInclude(JsonInclude.Include.NON_NULL)
data class BulkItemResult(
    val id: UUID,
    val ok: Boolean,
    val code: String? = null,
)

/** `BulkResult`: one result per id, in the order sent. */
data class BulkResult(
    val results: List<BulkItemResult>,
)

/** `AssignInput`: the member (account id) the item goes to. */
data class AssignInput(
    @field:NotNull val assigneeId: UUID? = null,
)

/** `SnoozeInput`: until when the item is hidden (later than now). */
data class SnoozeInput(
    @field:NotNull val until: Instant? = null,
)

/** `FileInput`: the client group (and entity) the e-mail is about; attachments go to document-service later. */
data class FileInput(
    @field:NotNull val clientId: UUID? = null,
    val entityId: UUID? = null,
    val saveAttachments: Boolean? = null,
)

/** `DoneInput`: how the item was closed. */
data class DoneInput(
    @field:NotNull @field:Pattern(regexp = "replied|task|filed|archived") val resolution: String? = null,
)

/** `PriorityInput`: how urgent the item is. */
data class PriorityInput(
    @field:NotNull @field:Pattern(regexp = "normal|urgent") val priority: String? = null,
)

/** `ToTaskInput`: the task's title (kept here, sealed; the task holds a reference back), its assignee and due date. */
data class ToTaskInput(
    @field:Size(max = 200) val title: String? = null,
    val assigneeId: UUID? = null,
    val due: LocalDate? = null,
)

/** `SendInput`: send at [sendAt] (later than now), or now when it is left out. */
data class SendInput(
    val sendAt: Instant? = null,
)

/** `GET /v1/mail`: `q` matches the whole subject (case ignored) through its keyed index; `assignee` is the author. */
data class MailListParams(
    val status: String? = null,
    val client: UUID? = null,
    val entity: UUID? = null,
    val assignee: UUID? = null,
    val q: String? = null,
    val sort: String? = null,
    val limit: Int? = null,
    val cursor: String? = null,
)

/** `GET /v1/templates`: `q` matches part of the name. */
data class TemplateListParams(
    val status: String? = null,
    val kind: String? = null,
    val category: String? = null,
    val q: String? = null,
    val sort: String? = null,
    val limit: Int? = null,
    val cursor: String? = null,
)

/** One attachment of an inbound message: where the provider holds the bytes for a short time. */
data class InboundAttachment(
    @field:NotBlank @field:Size(max = 2000) val contentRef: String? = null,
    @field:Size(max = 200) val mimeType: String? = null,
    @field:Min(0) val sizeBytes: Long? = null,
)

/** `InboundMail`: the provider's parsed message. Addresses, subject and text are personal data: sealed, never logged. */
data class InboundMail(
    @field:NotBlank @field:Size(max = 300) val messageId: String? = null,
    @field:Size(max = 300) val inReplyTo: String? = null,
    @field:NotBlank @field:Email @field:Size(max = 320) val from: String? = null,
    @field:NotEmpty @field:Size(max = 50) val to: List<
        @Email
        @Size(max = 320)
        String,
    >? = null,
    @field:Size(max = 998) val subject: String? = null,
    @field:Size(max = 200000) val text: String? = null,
    @field:NotNull val receivedAt: Instant? = null,
    @field:Size(max = 30) @field:Valid val attachments: List<InboundAttachment>? = null,
)

/** `GET /v1/threads`: `q` matches the whole subject (case ignored) through its keyed index; subjects are sealed. */
data class ThreadListParams(
    val status: String? = null,
    val client: UUID? = null,
    val entity: UUID? = null,
    val channel: String? = null,
    /** AF13 (flag `firm.thread_states`): `us` the client wrote last, `client` the firm did. */
    val waiting: String? = null,
    /** AF13: only threads with a message the caller has not read. */
    val unread: Boolean? = null,
    /** AF13: only threads the client has waited on past the firm's first-reply hours. */
    val overdue: Boolean? = null,
    val q: String? = null,
    val sort: String? = null,
    val limit: Int? = null,
    val cursor: String? = null,
)

/** `GET /v1/messages`: the messages of [thread], or of [client]'s chat thread; one of the two. */
data class MessageListParams(
    val thread: UUID? = null,
    val client: UUID? = null,
    val limit: Int? = null,
    val cursor: String? = null,
)

/** `GET /v1/comments`: the comment thread of [record] (`service:type:id`). */
data class CommentListParams(
    val record: String? = null,
    val limit: Int? = null,
    val cursor: String? = null,
)

/** `CommentInput`: a comment's text and the members (account ids) it mentions. The text is personal data. */
data class CommentInput(
    @field:Size(max = 200) val record: String? = null,
    @field:NotBlank @field:Size(min = 1, max = 5000) val body: String? = null,
    @field:Size(max = 20) val mentions: List<UUID>? = null,
)

/** `Comment`: one comment of a record's thread; [body] is empty and [deletedAt] set once it was deleted. */
data class Comment(
    val id: UUID,
    val record: String,
    val authorId: String,
    val body: String,
    val mentions: List<String>,
    val version: Int,
    val createdAt: Instant,
    val editedAt: Instant?,
    val deletedAt: Instant?,
)

/** `CommentPage`: oldest first. */
data class CommentPage(
    val items: List<Comment>,
    val nextCursor: String?,
)
