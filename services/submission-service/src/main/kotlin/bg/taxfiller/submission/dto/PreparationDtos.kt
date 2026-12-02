package bg.taxfiller.submission.dto

import jakarta.validation.constraints.Min
import jakarta.validation.constraints.NotNull
import java.time.Instant
import java.util.UUID

data class PrepareRequest(
    val caseId: UUID,
    @field:NotNull
    @field:Min(0)
    val caseVersion: Int?,
)

/** The `Preparation` of the contract: never the snapshot. */
data class PreparationResponse(
    val id: UUID,
    val caseId: UUID,
    val taxYear: Int,
    val currency: String,
    val caseVersion: Int,
    val rulePackVersion: String,
    /** SHA-256 of the rule pack files (PV17); null for a preparation made before it was kept. */
    val rulePackChecksum: String?,
    val status: String,
    val createdAt: Instant,
    val createdBy: UUID,
    /** How the return may be filed: only these routes are offered. */
    val channels: List<String>,
    /** True when the law allows electronic filing only (a self-insured person); [electronicOnlyReason] says why. */
    val electronicOnly: Boolean,
    val electronicOnlyReason: String?,
)

data class PreparationListResponse(
    val preparations: List<PreparationResponse>,
)
