package bg.taxfiller.audit.entity

import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** One row of `decision_record`: the record's fields as columns plus its place in the day's hash chain. */
data class DecisionRecordEntity(
    val decisionId: UUID,
    val schemaVersion: Int,
    val decidedAt: Instant,
    val service: String,
    val subject: String,
    val actor: String?,
    val relationship: String?,
    val bundle: String?,
    val permission: String,
    val resourceType: String,
    val resourceId: String?,
    /** Whose data it was; null for platform records and rows stored before the field existed. */
    val owner: String?,
    /** The firm the record belongs to; null outside a firm and for rows stored before the field existed (AX11). */
    val firmId: String? = null,
    /** The client group the record belongs to; null outside a client and for rows stored before the field existed (AF28). */
    val clientId: String? = null,
    val result: String,
    val reason: String?,
    val needsSecondApprover: Boolean,
    val requestId: String?,
    val traceId: String?,
    val receivedAt: Instant,
    val day: LocalDate,
    val seq: Long,
    val prevHash: String,
    val hash: String,
)

/** The end of a day's chain: the last sequence number and hash, or none when the day has no row yet. */
data class ChainHeadEntity(
    val seq: Long,
    val hash: String,
)
