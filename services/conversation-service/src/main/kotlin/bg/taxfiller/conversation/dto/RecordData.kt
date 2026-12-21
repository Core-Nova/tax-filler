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
import java.util.UUID

// The `*Data` schemas of contracts/openapi/conversation.yaml: a create's body, an edit after the merge patch, and
// `data` in every response. Fields are nullable so a missing one is a 400 `validation_failed` naming it, not a parse
// error. Member ids are account ids (token `sub`, identity `MemberData.userId`), the ids the access checks use.

/**
 * `MailboxData`: a shared or personal mailbox that feeds Triage. [inboundAddress] is the per-mailbox address the firm
 * forwards to; its secret token is shown once, in the answer to the create, and masked afterwards.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class MailboxData(
    @field:NotBlank @field:Email @field:Size(max = 320) val address: String? = null,
    @field:NotNull @field:Pattern(regexp = "shared|personal") val kind: String? = null,
    val ownerId: UUID? = null,
    @field:NotNull @field:Pattern(regexp = "forwarding|microsoft365") val method: String? = null,
    @field:Size(max = 400) val inboundAddress: String? = null,
    val lastReceivedAt: Instant? = null,
)

/**
 * `TriageItemData`: inbound e-mail waiting for the firm. [subject], [fromAddress] and [taskTitle] (the title of the
 * task `to-task` asked work-service for, which holds a reference back only) are personal data: sealed at rest and
 * filled in for the response only. The rest are ids, codes and times; [coveredFor] is the member who was away when the
 * system gave the item to their cover.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class TriageItemData(
    val mailboxId: UUID? = null,
    val threadId: UUID? = null,
    val messageId: UUID? = null,
    @field:Email val fromAddress: String? = null,
    @field:Size(max = 998) val subject: String? = null,
    val receivedAt: Instant? = null,
    @field:Min(0) val attachmentCount: Int? = null,
    val clientId: UUID? = null,
    val entityId: UUID? = null,
    val assigneeId: UUID? = null,
    val coveredFor: UUID? = null,
    val snoozedUntil: Instant? = null,
    val firstReplyAt: Instant? = null,
    /** Computed when read (AF37, flag `firm.inbox_tools`): creation time plus the firm's first-reply hours; never stored. */
    val firstReplyDueAt: Instant? = null,
    val overdue: Boolean? = null,
    @field:Pattern(regexp = "replied|task|filed|archived") val resolution: String? = null,
    val taskId: UUID? = null,
    @field:Size(max = 200) val taskTitle: String? = null,
    @field:Pattern(regexp = "normal|urgent") val priority: String? = null,
    /** The firm e-mail that bounced hard (AX08): the item asks a member to fix the address and resend; server-owned. */
    val mailId: UUID? = null,
)

/**
 * `ThreadData`: one conversation of a client group, tagged by entity. [subject] is personal data: sealed at rest and
 * filled in for the response only. Only [entityIds] and [subject] change by `PATCH`; the rest is kept by the service.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class ThreadData(
    val clientId: UUID? = null,
    @field:Size(max = 50) val entityIds: List<UUID>? = null,
    @field:Size(max = 998) val subject: String? = null,
    @field:Pattern(regexp = "email|chat") val channel: String? = null,
    @field:Min(0) val messageCount: Int? = null,
    val lastMessageAt: Instant? = null,
    @field:Min(0) val unreadCount: Int? = null,
    /** AF14a: attachments of the thread document-service could not give the client yet; absent when none. Filing again retries. */
    @field:Min(0) val attachmentsPending: Int? = null,
    /** Who wrote last (AF13): `in` the client or an outside sender, `out` the firm. Shown with `firm.thread_states` only. */
    @field:Pattern(regexp = "in|out") val lastDirection: String? = null,
    /** When the client's unanswered run began (AF13, flag `firm.thread_states`); absent once the firm answered. */
    val waitingSince: Instant? = null,
    /** Who owes the next answer (AF13, computed when read): `us` the firm, `client` the client; absent on an archived thread. */
    @field:Pattern(regexp = "us|client") val waiting: String? = null,
    /** The first-reply hours of AF37 after `waitingSince`, while the firm owes the answer (AF13, computed when read). */
    val replyDueAt: Instant? = null,
    val overdue: Boolean? = null,
    /** Incoming messages after the caller's own read marker (AF13, computed when read). */
    @field:Min(0) val unreadForMe: Int? = null,
)

/** `AttachmentRef`: a file held by document-service; the bytes never pass through this service. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class AttachmentRef(
    @field:NotNull val documentId: UUID? = null,
    @field:Size(max = 200) val mimeType: String? = null,
    @field:Min(0) val sizeBytes: Long? = null,
)

/**
 * `MessageData`: one e-mail or chat message of a thread. [body] is personal data: sealed at rest, returned only by the
 * message routes. A chat message names its thread, or [clientId] for the client's chat thread (made on first use);
 * [clientId] is not kept on the message. [direction], [channel], [authorKind], [authorId] and [sentAt] are the server's.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class MessageData(
    val threadId: UUID? = null,
    val clientId: UUID? = null,
    @field:Pattern(regexp = "in|out") val direction: String? = null,
    @field:Pattern(regexp = "email|chat") val channel: String? = null,
    @field:Pattern(regexp = "member|contact|external") val authorKind: String? = null,
    @field:Size(max = 100) val authorId: String? = null,
    @field:NotBlank @field:Size(max = 20000) val body: String? = null,
    @field:Size(max = 20) @field:Valid val attachments: List<AttachmentRef>? = null,
    val sentAt: Instant? = null,
    /** AF58 (flag `portal.return_documents`): the record a chat message asks about, `work:request_item:<uuid>`. */
    @field:Size(max = 100) val about: String? = null,
)

/**
 * `MailData`: an e-mail the firm writes to a client group. [to], [cc], [subject] and [body] are personal data: sealed at
 * rest, returned only by the mail routes. With [templateId] on create, a missing [subject] or [body] comes from the live
 * template with its placeholders filled for the client. [authorId], [sendAt] and [sentAt] are the server's.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class MailData(
    @field:NotNull val clientId: UUID? = null,
    val entityId: UUID? = null,
    val threadId: UUID? = null,
    val mailboxId: UUID? = null,
    val templateId: UUID? = null,
    @field:NotEmpty @field:Size(max = 20) val to: List<
        @Email
        @Size(max = 320)
        String,
    >? = null,
    @field:Size(max = 20) val cc: List<
        @Email
        @Size(max = 320)
        String,
    >? = null,
    @field:Size(max = 300) val subject: String? = null,
    @field:Size(max = 50000) val body: String? = null,
    @field:Size(max = 20) @field:Valid val attachments: List<AttachmentRef>? = null,
    @field:Size(max = 100) val authorId: String? = null,
    val sendAt: Instant? = null,
    val sentAt: Instant? = null,
    /** AX08, from the provider's delivery events (server-kept, cleared by `resend`): when it was delivered, opened, bounced. */
    val deliveredAt: Instant? = null,
    val openedAt: Instant? = null,
    val bouncedAt: Instant? = null,
    /** AX08: the coarse class of a bounce; never the provider's diagnostic text. */
    @field:Pattern(regexp = "hard|soft|blocked") val bounceClass: String? = null,
)

/**
 * `TemplateData`: a whole message with a subject (`template`) or a short reusable text (`snippet`). Placeholders are
 * `{{name}}`; [variables] lists them and is the server's (read from [subject] and [body]). Holds no client data.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class TemplateData(
    @field:NotNull @field:Pattern(regexp = "template|snippet") val kind: String? = null,
    @field:Size(max = 40) @field:Pattern(regexp = "[a-z][a-z0-9-]*") val category: String? = null,
    @field:NotBlank @field:Size(max = 120) val name: String? = null,
    @field:Size(max = 300) val subject: String? = null,
    @field:NotBlank @field:Size(max = 20000) val body: String? = null,
    @field:Pattern(regexp = "bg|en") val language: String? = null,
    @field:Size(max = 50) val variables: List<String>? = null,
)
