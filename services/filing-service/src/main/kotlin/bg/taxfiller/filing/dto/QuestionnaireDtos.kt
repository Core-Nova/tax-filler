package bg.taxfiller.filing.dto

import com.fasterxml.jackson.annotation.JsonInclude
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** One block of `GET /v1/cases/{id}/progress` (AF57): the engine's key, title and state. */
data class BlockProgressResponse(
    val key: String,
    /** `{bg, en}` from the rule pack; null when the engine sent none. */
    val title: Map<String, String>?,
    val state: String,
)

/** `GET /v1/cases/{id}/progress` (AF57). No answer values. */
data class ProgressResponse(
    val blocks: List<BlockProgressResponse>,
    val answered: Int,
    val total: Int,
    /** True when no required question is open. */
    val complete: Boolean,
    val submittedAt: Instant?,
    val locked: Boolean,
    /** `sent_for_approval`, `approved` or `filed` while locked; null otherwise. */
    val lockReason: String?,
)

/** `POST /v1/cases/{id}/paid-note` (AF60): the day she paid, as she says. */
data class PaidNoteRequest(
    val paidOn: LocalDate? = null,
)

/** One income kind of the summary (AF60): the engine's category, its label from the result, and the gross amount. */
data class SummaryIncome(
    val kind: String,
    val label: Map<String, String>?,
    val amount: String,
)

/** One relief of the summary: the engine's key, its label from the result, and the allowed amount. */
data class SummaryRelief(
    val key: String,
    val label: Map<String, String>?,
    val amount: String,
)

/** The result of the summary: `to_pay`, `refund` or `nothing`, and the amount (never negative). */
data class SummaryResult(
    val kind: String,
    val amount: String,
)

/** `GET /v1/cases/{id}/summary` (AF60): the plain summary of the latest computation. Decimal strings. */
data class SummaryResponse(
    val caseId: UUID,
    val taxYear: Int,
    val currency: String,
    val packVersion: String,
    val computedAt: Instant,
    /** The case version the computation is of; a later change to the case makes it stale (`current` false). */
    val caseVersion: Int,
    val current: Boolean,
    val incomes: List<SummaryIncome>,
    val withheld: String,
    val reliefs: List<SummaryRelief>,
    val result: SummaryResult,
    val verify: List<String>,
    /** Her own note of the day she paid; left out when there is none. */
    @get:JsonInclude(JsonInclude.Include.NON_NULL)
    val paidOn: LocalDate? = null,
)
