package bg.taxfiller.work.dto

import com.fasterxml.jackson.annotation.JsonInclude
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/**
 * One line of a request as its client sees it (`GET /v1/portal/requests`): what to send and whether a file is in.
 * AF58 (flag `portal.return_documents`) adds the line's [state], why and where to get it, from when, her own note and
 * the firm's reason when it sent a file back. Nothing internal (no firm note, no member).
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class PortalRequestLine(
    val id: UUID,
    val title: String,
    val kind: String? = null,
    val period: String? = null,
    val note: String? = null,
    val required: Boolean,
    val received: Boolean,
    val state: String? = null,
    val docType: String? = null,
    val copy: Int? = null,
    val why: Map<String, String>? = null,
    val where: Map<String, String>? = null,
    val availableFrom: LocalDate? = null,
    val stateNote: String? = null,
    val rejectReason: RejectReason? = null,
    val portalKind: String? = null,
)

/** How many of the required lines have a file. */
data class PortalProgress(
    val received: Int,
    val required: Int,
)

/**
 * A document request of a client group the contact may upload for: `status` is `sent`, `viewed`, `partial` or
 * `complete`. AF58: [version] is the `If-Match` of the line routes, [kind] `return` with [caseId] for a return's request.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class PortalRequest(
    val id: UUID,
    val clientId: UUID,
    val title: String?,
    val status: String,
    val due: LocalDate?,
    val progress: PortalProgress,
    val lines: List<PortalRequestLine>,
    val version: Int? = null,
    val kind: String? = null,
    val caseId: UUID? = null,
)

/** `GET /v1/portal/requests`. */
data class PortalRequestList(
    val items: List<PortalRequest>,
)

/** AF58 `…/dont-have`: her note why she does not have the document (at most 500 characters, optional). */
data class DontHaveInput(
    @field:Size(max = 500) val note: String? = null,
)

/** AF58 `…/later`: the day the document will be available (at most 12 months ahead). */
data class LaterInput(
    @field:NotNull val until: LocalDate? = null,
)

/** AF58 `…/reject`: why the firm sends the file back (shown to the client, never in a notice). */
data class RejectInput(
    @field:NotBlank @field:Pattern(regexp = "unreadable|wrong_document|wrong_year|incomplete|other") val code: String? = null,
    @field:Size(max = 500) val note: String? = null,
)

/**
 * AF59/AF60 `GET /v1/portal/returns`: one return of the client group as its contact sees it: the job's client-visible
 * [status] (`preparing`, `awaiting_approval`, `approved`, `filed`), its due date, the NRA receipt number and time once
 * filed, the approval waiting for her and why the firm has not started yet ([holds], `aml`). No member, no internal task.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class PortalReturn(
    val jobId: UUID,
    val caseId: UUID?,
    val year: Int?,
    val status: String,
    val due: LocalDate? = null,
    val nraNumber: String? = null,
    val filedAt: Instant? = null,
    val approvalId: UUID? = null,
    val holds: List<String> = emptyList(),
)

/** `GET /v1/portal/returns`. */
data class PortalReturnList(
    val items: List<PortalReturn>,
)
