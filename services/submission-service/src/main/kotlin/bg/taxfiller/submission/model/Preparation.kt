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
    /** SHA-256 of the rule pack files of the computation (PV17); null for a preparation made before it was kept. */
    val rulePackChecksum: String? = null,
)

/** The result of a prepare call: [created] is false when the preparation already existed. */
data class PrepareOutcome(
    val preparation: Preparation,
    val created: Boolean,
)

/** What the caller asked for with `POST /v1/preparations`. */
data class PrepareCommand(
    val caseId: UUID,
    val caseVersion: Int,
    val idempotencyKey: String?,
)

/**
 * The case as filing-service reports it (`GET /v1/cases/{id}`). [taxpayerId] is whose case it is; an older filing-service
 * that does not send it leaves it null, and then nobody may prepare (the decision has no owner: 404).
 */
data class FilingCase(
    val id: UUID,
    val taxYear: Int,
    val currency: String,
    val status: String,
    val version: Int,
    val taxpayerId: UUID? = null,
    /** A corrective return (filing-service `kind: corrective`, PV20): the PDF marks it in the box at the top. */
    val corrective: Boolean = false,
)

/** filing-service's `GET /v1/cases/{id}/computation`: tax-engine's computation for one case version. */
data class FilingComputation(
    val caseVersion: Int,
    val rulePackVersion: String,
    val computedAt: String,
    val computation: JsonNode,
) {
    /** SHA-256 of the rule pack files, as tax-engine put it in the computation (PV17); null when absent. */
    val rulePackChecksum: String?
        get() = computation["packChecksum"]?.takeIf { !it.isNull }?.asText()
}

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
