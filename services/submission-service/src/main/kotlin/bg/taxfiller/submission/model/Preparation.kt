package bg.taxfiller.submission.model

import com.fasterxml.jackson.databind.JsonNode
import java.time.Instant
import java.util.UUID

/** A stored preparation. [snapshot] is what filing-service reported, kept unchanged; it is never logged. */
data class Preparation(
    val id: UUID,
    val caseId: UUID,
    val caseVersion: Int,
    val taxYear: Int,
    val currency: String,
    val rulePackVersion: String,
    val taxpayerSub: UUID,
    val preparedBy: UUID,
    val createdAt: Instant,
    val snapshot: JsonNode,
    val snapshotSha256: String,
)

/** The result of a prepare call: [created] is false when the preparation already existed. */
data class PrepareOutcome(
    val preparation: Preparation,
    val created: Boolean,
)

/** What the caller asked for with `POST /preparations`. */
data class PrepareCommand(
    val caseId: UUID,
    val caseVersion: Int,
    val idempotencyKey: String?,
)

/**
 * The case as filing-service reports it (`GET /cases/{id}`). [taxpayerId] is whose case it is; an older filing-service
 * that does not send it leaves it null, and then nobody may prepare (the decision has no owner: 404).
 */
data class FilingCase(
    val id: UUID,
    val taxYear: Int,
    val currency: String,
    val status: String,
    val version: Int,
    val taxpayerId: UUID? = null,
)

/** filing-service's `GET /cases/{id}/computation`: tax-engine's computation for one case version. */
data class FilingComputation(
    val caseVersion: Int,
    val rulePackVersion: String,
    val computedAt: String,
    val computation: JsonNode,
)

/** A rendered PDF and the file name to offer for it. */
data class RenderedForm(
    val bytes: ByteArray,
    val filename: String,
)

/** An ERROR issue of the computation, as listed in the 422 `errors`. */
data class ComputationIssue(
    val field: String,
    val code: String,
)
