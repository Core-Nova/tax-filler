package bg.taxfiller.conversation.dto

import com.fasterxml.jackson.annotation.JsonInclude
import jakarta.validation.constraints.Email
import jakarta.validation.constraints.Min
import jakarta.validation.constraints.NotBlank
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
 * `TriageItemData`: inbound e-mail waiting for the firm. [subject] and [fromAddress] are personal data: sealed at
 * rest and filled in for the response only. The rest are ids, codes and times.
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
    val snoozedUntil: Instant? = null,
    @field:Pattern(regexp = "replied|task|filed|archived") val resolution: String? = null,
    val taskId: UUID? = null,
    @field:Pattern(regexp = "normal|urgent") val priority: String? = null,
)
