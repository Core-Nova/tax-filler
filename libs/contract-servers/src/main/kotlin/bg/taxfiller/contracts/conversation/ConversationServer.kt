// GENERATED from contracts/openapi/conversation.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.conversation

import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PatchMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.ResponseStatus
import java.time.Instant
import java.util.UUID

// Not generated (implement these by hand):
//   POST /v1/inbound/raw (receiveRawInboundMail): request body message/rfc822
//   GET /actuator/health/liveness (healthLive): outside /v1 (framework or @Unversioned)
//   GET /version (version): outside /v1 (framework or @Unversioned)

/** `POST /v1/triage-items/{id}/assign` of conversation-service (`assignTriageItem`). */
interface AssignTriageItemEndpoint {
    @PostMapping("/triage-items/{id}/assign")
    fun assignTriageItem(
        @PathVariable("id") id: UUID,
        @RequestBody request: AssignInput,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<TriageItem>
}

/** `POST /v1/triage-items/bulk` of conversation-service (`bulkTriageItems`). */
interface BulkTriageItemsEndpoint {
    @PostMapping("/triage-items/bulk")
    fun bulkTriageItems(
        @RequestBody request: BulkRequest,
    ): BulkResult
}

/** `POST /v1/comments` of conversation-service (`createComment`). */
interface CreateCommentEndpoint {
    @PostMapping("/comments")
    @ResponseStatus(HttpStatus.CREATED)
    fun createComment(
        @RequestBody request: CommentInput,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
    ): Comment
}

/** `POST /v1/mail` of conversation-service (`createMail`). */
interface CreateMailEndpoint {
    @PostMapping("/mail")
    fun createMail(
        @RequestBody request: MailData,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
    ): ResponseEntity<Mail>
}

/** `POST /v1/mailboxes` of conversation-service (`createMailbox`). */
interface CreateMailboxEndpoint {
    @PostMapping("/mailboxes")
    fun createMailbox(
        @RequestBody request: MailboxData,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
    ): ResponseEntity<Mailbox>
}

/** `POST /v1/templates` of conversation-service (`createTemplate`). */
interface CreateTemplateEndpoint {
    @PostMapping("/templates")
    fun createTemplate(
        @RequestBody request: TemplateData,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
    ): ResponseEntity<Template>
}

/** `DELETE /v1/comments/{id}` of conversation-service (`deleteComment`). */
interface DeleteCommentEndpoint {
    @DeleteMapping("/comments/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun deleteComment(
        @PathVariable("id") id: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    )
}

/** `DELETE /v1/mail/{id}` of conversation-service (`deleteMail`). */
interface DeleteMailEndpoint {
    @DeleteMapping("/mail/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun deleteMail(
        @PathVariable("id") id: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    )
}

/** `DELETE /v1/mailboxes/{id}` of conversation-service (`deleteMailbox`). */
interface DeleteMailboxEndpoint {
    @DeleteMapping("/mailboxes/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun deleteMailbox(
        @PathVariable("id") id: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    )
}

/** `DELETE /v1/templates/{id}` of conversation-service (`deleteTemplate`). */
interface DeleteTemplateEndpoint {
    @DeleteMapping("/templates/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun deleteTemplate(
        @PathVariable("id") id: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    )
}

/** `POST /v1/triage-items/{id}/done` of conversation-service (`doneTriageItem`). */
interface DoneTriageItemEndpoint {
    @PostMapping("/triage-items/{id}/done")
    fun doneTriageItem(
        @PathVariable("id") id: UUID,
        @RequestBody request: DoneInput,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<TriageItem>
}

/** `POST /v1/triage-items/{id}/file` of conversation-service (`fileTriageItem`). */
interface FileTriageItemEndpoint {
    @PostMapping("/triage-items/{id}/file")
    fun fileTriageItem(
        @PathVariable("id") id: UUID,
        @RequestBody request: FileInput,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<TriageItem>
}

/** `GET /v1/away` of conversation-service (`getAway`). */
interface GetAwayEndpoint {
    @GetMapping("/away")
    fun getAway(
        @RequestParam("client") client: UUID,
    ): AwayNotice
}

/** `GET /v1/chat/state` of conversation-service (`getChatState`). */
interface GetChatStateEndpoint {
    @GetMapping("/chat/state")
    fun getChatState(
        @RequestParam("client") client: UUID,
    ): ChatState
}

/** `GET /v1/hand-back` of conversation-service (`getConversationHandBack`). */
interface GetConversationHandBackEndpoint {
    @GetMapping("/hand-back")
    fun getConversationHandBack(): ConversationHandBackResponse
}

/** `GET /v1/feedback/prompt` of conversation-service (`getFeedbackPrompt`). */
interface GetFeedbackPromptEndpoint {
    @GetMapping("/feedback/prompt")
    fun getFeedbackPrompt(): FeedbackPrompt
}

/** `GET /v1/mail-settings` of conversation-service (`getFirmMailSettings`). */
interface GetFirmMailSettingsEndpoint {
    @GetMapping("/mail-settings")
    fun getFirmMailSettings(): FirmMailSettings
}

/** `GET /v1/inbox/settings` of conversation-service (`getInboxSettings`). */
interface GetInboxSettingsEndpoint {
    @GetMapping("/inbox/settings")
    fun getInboxSettings(): InboxSettings
}

/** `GET /v1/mail/{id}` of conversation-service (`getMail`). */
interface GetMailEndpoint {
    @GetMapping("/mail/{id}")
    fun getMail(
        @PathVariable("id") id: UUID,
    ): ResponseEntity<Mail>
}

/** `GET /v1/mailboxes/{id}` of conversation-service (`getMailbox`). */
interface GetMailboxEndpoint {
    @GetMapping("/mailboxes/{id}")
    fun getMailbox(
        @PathVariable("id") id: UUID,
    ): ResponseEntity<Mailbox>
}

/** `GET /v1/mailboxes/{id}/history` of conversation-service (`getMailboxHistory`). */
interface GetMailboxHistoryEndpoint {
    @GetMapping("/mailboxes/{id}/history")
    fun getMailboxHistory(
        @PathVariable("id") id: UUID,
        @RequestParam("cursor", required = false) cursor: String?,
        @RequestParam("limit", required = false) limit: Int?,
    ): HistoryPage
}

/** `GET /v1/mail/{id}/history` of conversation-service (`getMailHistory`). */
interface GetMailHistoryEndpoint {
    @GetMapping("/mail/{id}/history")
    fun getMailHistory(
        @PathVariable("id") id: UUID,
        @RequestParam("cursor", required = false) cursor: String?,
        @RequestParam("limit", required = false) limit: Int?,
    ): HistoryPage
}

/** `GET /v1/messages/{id}` of conversation-service (`getMessage`). */
interface GetMessageEndpoint {
    @GetMapping("/messages/{id}")
    fun getMessage(
        @PathVariable("id") id: UUID,
    ): ResponseEntity<Message>
}

/** `GET /v1/templates/{id}` of conversation-service (`getTemplate`). */
interface GetTemplateEndpoint {
    @GetMapping("/templates/{id}")
    fun getTemplate(
        @PathVariable("id") id: UUID,
    ): ResponseEntity<Template>
}

/** `GET /v1/templates/{id}/history` of conversation-service (`getTemplateHistory`). */
interface GetTemplateHistoryEndpoint {
    @GetMapping("/templates/{id}/history")
    fun getTemplateHistory(
        @PathVariable("id") id: UUID,
        @RequestParam("cursor", required = false) cursor: String?,
        @RequestParam("limit", required = false) limit: Int?,
    ): HistoryPage
}

/** `GET /v1/threads/{id}` of conversation-service (`getThread`). */
interface GetThreadEndpoint {
    @GetMapping("/threads/{id}")
    fun getThread(
        @PathVariable("id") id: UUID,
    ): ResponseEntity<Thread>
}

/** `GET /v1/threads/{id}/history` of conversation-service (`getThreadHistory`). */
interface GetThreadHistoryEndpoint {
    @GetMapping("/threads/{id}/history")
    fun getThreadHistory(
        @PathVariable("id") id: UUID,
        @RequestParam("cursor", required = false) cursor: String?,
        @RequestParam("limit", required = false) limit: Int?,
    ): HistoryPage
}

/** `GET /v1/triage-items/{id}` of conversation-service (`getTriageItem`). */
interface GetTriageItemEndpoint {
    @GetMapping("/triage-items/{id}")
    fun getTriageItem(
        @PathVariable("id") id: UUID,
    ): ResponseEntity<TriageItem>
}

/** `GET /v1/triage-items/{id}/history` of conversation-service (`getTriageItemHistory`). */
interface GetTriageItemHistoryEndpoint {
    @GetMapping("/triage-items/{id}/history")
    fun getTriageItemHistory(
        @PathVariable("id") id: UUID,
        @RequestParam("cursor", required = false) cursor: String?,
        @RequestParam("limit", required = false) limit: Int?,
    ): HistoryPage
}

/** `GET /v1/comments` of conversation-service (`listComments`). */
interface ListCommentsEndpoint {
    @GetMapping("/comments")
    fun listComments(
        @RequestParam("record") record: String,
        @RequestParam("cursor", required = false) cursor: String?,
        @RequestParam("limit", required = false) limit: Int?,
    ): CommentPage
}

/** `GET /v1/mail` of conversation-service (`listMail`). */
interface ListMailEndpoint {
    @Suppress("LongParameterList") // the contract has this many parameters
    @GetMapping("/mail")
    fun listMail(
        @RequestParam("status", required = false) status: String?,
        @RequestParam("client", required = false) client: UUID?,
        @RequestParam("entity", required = false) entity: UUID?,
        @RequestParam("assignee", required = false) assignee: UUID?,
        @RequestParam("q", required = false) q: String?,
        @RequestParam("sort", required = false) sort: String?,
        @RequestParam("cursor", required = false) cursor: String?,
        @RequestParam("limit", required = false) limit: Int?,
    ): RecordPage
}

/** `GET /v1/mailboxes` of conversation-service (`listMailboxes`). */
interface ListMailboxesEndpoint {
    @GetMapping("/mailboxes")
    fun listMailboxes(
        @RequestParam("status", required = false) status: String?,
        @RequestParam("kind", required = false) kind: String?,
        @RequestParam("cursor", required = false) cursor: String?,
        @RequestParam("limit", required = false) limit: Int?,
    ): RecordPage
}

/** `GET /v1/messages` of conversation-service (`listMessages`). */
interface ListMessagesEndpoint {
    @GetMapping("/messages")
    fun listMessages(
        @RequestParam("thread", required = false) thread: UUID?,
        @RequestParam("client", required = false) client: UUID?,
        @RequestParam("cursor", required = false) cursor: String?,
        @RequestParam("limit", required = false) limit: Int?,
    ): RecordPage
}

/** `GET /v1/record-kinds` of conversation-service (`listRecordKinds`). */
interface ListRecordKindsEndpoint {
    @GetMapping("/record-kinds")
    fun listRecordKinds(): RecordKindsPage
}

/** `GET /v1/templates` of conversation-service (`listTemplates`). */
interface ListTemplatesEndpoint {
    @Suppress("LongParameterList") // the contract has this many parameters
    @GetMapping("/templates")
    fun listTemplates(
        @RequestParam("status", required = false) status: String?,
        @RequestParam("kind", required = false) kind: String?,
        @RequestParam("category", required = false) category: String?,
        @RequestParam("q", required = false) q: String?,
        @RequestParam("sort", required = false) sort: String?,
        @RequestParam("cursor", required = false) cursor: String?,
        @RequestParam("limit", required = false) limit: Int?,
    ): RecordPage
}

/** `GET /v1/threads` of conversation-service (`listThreads`). */
interface ListThreadsEndpoint {
    @Suppress("LongParameterList") // the contract has this many parameters
    @GetMapping("/threads")
    fun listThreads(
        @RequestParam("status", required = false) status: String?,
        @RequestParam("client", required = false) client: UUID?,
        @RequestParam("entity", required = false) entity: UUID?,
        @RequestParam("channel", required = false) channel: String?,
        @RequestParam("waiting", required = false) waiting: String?,
        @RequestParam("unread", required = false) unread: Boolean?,
        @RequestParam("overdue", required = false) overdue: Boolean?,
        @RequestParam("q", required = false) q: String?,
        @RequestParam("sort", required = false) sort: String?,
        @RequestParam("cursor", required = false) cursor: String?,
        @RequestParam("limit", required = false) limit: Int?,
    ): RecordPage
}

/** `GET /v1/triage-items` of conversation-service (`listTriageItems`). */
interface ListTriageItemsEndpoint {
    @Suppress("LongParameterList") // the contract has this many parameters
    @GetMapping("/triage-items")
    fun listTriageItems(
        @RequestParam("status", required = false) status: String?,
        @RequestParam("assignee", required = false) assignee: UUID?,
        @RequestParam("client", required = false) client: UUID?,
        @RequestParam("entity", required = false) entity: UUID?,
        @RequestParam("mailbox", required = false) mailbox: UUID?,
        @RequestParam("coveredFor", required = false) coveredFor: UUID?,
        @RequestParam("overdue", required = false) overdue: Boolean?,
        @RequestParam("q", required = false) q: String?,
        @RequestParam("sort", required = false) sort: String?,
        @RequestParam("cursor", required = false) cursor: String?,
        @RequestParam("limit", required = false) limit: Int?,
    ): RecordPage
}

/** `POST /v1/chat/read` of conversation-service (`markChatRead`). */
interface MarkChatReadEndpoint {
    @PostMapping("/chat/read")
    fun markChatRead(
        @RequestParam("client") client: UUID,
    ): ChatState
}

/** `POST /v1/threads/{id}/read` of conversation-service (`markThreadRead`). */
interface MarkThreadReadEndpoint {
    @PostMapping("/threads/{id}/read")
    fun markThreadRead(
        @PathVariable("id") id: UUID,
    ): ResponseEntity<Thread>
}

/** `POST /v1/threads/{id}/unread` of conversation-service (`markThreadUnread`). */
interface MarkThreadUnreadEndpoint {
    @PostMapping("/threads/{id}/unread")
    fun markThreadUnread(
        @PathVariable("id") id: UUID,
    ): ResponseEntity<Thread>
}

/** `POST /v1/triage-items/{id}/priority` of conversation-service (`prioritiseTriageItem`). */
interface PrioritiseTriageItemEndpoint {
    @PostMapping("/triage-items/{id}/priority")
    fun prioritiseTriageItem(
        @PathVariable("id") id: UUID,
        @RequestBody request: PriorityInput,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<TriageItem>
}

/** `PUT /v1/mail-settings` of conversation-service (`putFirmMailSettings`). */
interface PutFirmMailSettingsEndpoint {
    @PutMapping("/mail-settings")
    fun putFirmMailSettings(
        @RequestBody request: FirmMailSettingsInput,
    ): FirmMailSettings
}

/** `PUT /v1/inbox/settings` of conversation-service (`putInboxSettings`). */
interface PutInboxSettingsEndpoint {
    @PutMapping("/inbox/settings")
    fun putInboxSettings(
        @RequestBody request: InboxSettings,
    ): InboxSettings
}

/** `PUT /v1/feedback/{id}` of conversation-service (`rateFeedback`). */
interface RateFeedbackEndpoint {
    @PutMapping("/feedback/{id}")
    fun rateFeedback(
        @PathVariable("id") id: UUID,
        @RequestBody request: FeedbackInput,
    ): Feedback
}

/** `POST /v1/inbound/delivery-events` of conversation-service (`receiveDeliveryEvents`). */
interface ReceiveDeliveryEventsEndpoint {
    @PostMapping("/inbound/delivery-events")
    @ResponseStatus(HttpStatus.ACCEPTED)
    fun receiveDeliveryEvents(
        @RequestBody request: DeliveryEventBatch,
        @RequestHeader("X-Signature") xSignature: String,
        @RequestHeader("X-Timestamp") xTimestamp: Instant,
    )
}

/** `POST /v1/inbound/{mailboxToken}` of conversation-service (`receiveInboundMail`). */
interface ReceiveInboundMailEndpoint {
    @PostMapping("/inbound/{mailboxToken}")
    @ResponseStatus(HttpStatus.ACCEPTED)
    fun receiveInboundMail(
        @PathVariable("mailboxToken") mailboxToken: String,
        @RequestBody request: InboundMail,
        @RequestHeader("X-Signature") xSignature: String,
        @RequestHeader("X-Timestamp") xTimestamp: Instant,
    )
}

/** `POST /v1/messages` of conversation-service (`sendChatMessage`). */
interface SendChatMessageEndpoint {
    @PostMapping("/messages")
    fun sendChatMessage(
        @RequestBody request: MessageData,
        @RequestHeader("Idempotency-Key") idempotencyKey: UUID,
    ): ResponseEntity<Message>
}

/** `POST /v1/mail/{id}/send` of conversation-service (`sendMail`). */
interface SendMailEndpoint {
    @PostMapping("/mail/{id}/send")
    fun sendMail(
        @PathVariable("id") id: UUID,
        @RequestBody request: SendInput,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Mail>
}

/** `POST /v1/triage-items/{id}/snooze` of conversation-service (`snoozeTriageItem`). */
interface SnoozeTriageItemEndpoint {
    @PostMapping("/triage-items/{id}/snooze")
    fun snoozeTriageItem(
        @PathVariable("id") id: UUID,
        @RequestBody request: SnoozeInput,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<TriageItem>
}

/** `POST /v1/mail/{id}/transitions` of conversation-service (`transitionMail`). */
interface TransitionMailEndpoint {
    @PostMapping("/mail/{id}/transitions")
    fun transitionMail(
        @PathVariable("id") id: UUID,
        @RequestBody request: TransitionRequest,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Mail>
}

/** `POST /v1/mailboxes/{id}/transitions` of conversation-service (`transitionMailbox`). */
interface TransitionMailboxEndpoint {
    @PostMapping("/mailboxes/{id}/transitions")
    fun transitionMailbox(
        @PathVariable("id") id: UUID,
        @RequestBody request: TransitionRequest,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Mailbox>
}

/** `POST /v1/messages/{id}/transitions` of conversation-service (`transitionMessage`). */
interface TransitionMessageEndpoint {
    @PostMapping("/messages/{id}/transitions")
    fun transitionMessage(
        @PathVariable("id") id: UUID,
        @RequestBody request: TransitionRequest,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Message>
}

/** `POST /v1/templates/{id}/transitions` of conversation-service (`transitionTemplate`). */
interface TransitionTemplateEndpoint {
    @PostMapping("/templates/{id}/transitions")
    fun transitionTemplate(
        @PathVariable("id") id: UUID,
        @RequestBody request: TransitionRequest,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Template>
}

/** `POST /v1/threads/{id}/transitions` of conversation-service (`transitionThread`). */
interface TransitionThreadEndpoint {
    @PostMapping("/threads/{id}/transitions")
    fun transitionThread(
        @PathVariable("id") id: UUID,
        @RequestBody request: TransitionRequest,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Thread>
}

/** `POST /v1/triage-items/{id}/to-task` of conversation-service (`triageItemToTask`). */
interface TriageItemToTaskEndpoint {
    @PostMapping("/triage-items/{id}/to-task")
    fun triageItemToTask(
        @PathVariable("id") id: UUID,
        @RequestBody request: ToTaskInput,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<TriageItem>
}

/** `PATCH /v1/comments/{id}` of conversation-service (`updateComment`). */
interface UpdateCommentEndpoint {
    @PatchMapping("/comments/{id}")
    fun updateComment(
        @PathVariable("id") id: UUID,
        @RequestBody request: CommentInput,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Comment>
}

/** `PATCH /v1/mail/{id}` of conversation-service (`updateMail`). */
interface UpdateMailEndpoint {
    @PatchMapping("/mail/{id}")
    fun updateMail(
        @PathVariable("id") id: UUID,
        @RequestBody request: MailData,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Mail>
}

/** `PATCH /v1/mailboxes/{id}` of conversation-service (`updateMailbox`). */
interface UpdateMailboxEndpoint {
    @PatchMapping("/mailboxes/{id}")
    fun updateMailbox(
        @PathVariable("id") id: UUID,
        @RequestBody request: MailboxData,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Mailbox>
}

/** `PATCH /v1/templates/{id}` of conversation-service (`updateTemplate`). */
interface UpdateTemplateEndpoint {
    @PatchMapping("/templates/{id}")
    fun updateTemplate(
        @PathVariable("id") id: UUID,
        @RequestBody request: TemplateData,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Template>
}

/** `PATCH /v1/threads/{id}` of conversation-service (`updateThread`). */
interface UpdateThreadEndpoint {
    @PatchMapping("/threads/{id}")
    fun updateThread(
        @PathVariable("id") id: UUID,
        @RequestBody request: ThreadData,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<Thread>
}

/** `POST /v1/mail-settings/verify` of conversation-service (`verifyFirmMailDomain`). */
interface VerifyFirmMailDomainEndpoint {
    @PostMapping("/mail-settings/verify")
    fun verifyFirmMailDomain(): FirmMailSettings
}

/** `POST /v1/triage-items/{id}/wait` of conversation-service (`waitTriageItem`). */
interface WaitTriageItemEndpoint {
    @PostMapping("/triage-items/{id}/wait")
    fun waitTriageItem(
        @PathVariable("id") id: UUID,
        @RequestHeader("If-Match") ifMatch: String,
    ): ResponseEntity<TriageItem>
}
