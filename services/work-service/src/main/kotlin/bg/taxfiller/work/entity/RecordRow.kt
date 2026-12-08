package bg.taxfiller.work.entity

import java.time.Instant
import java.util.UUID

/** A row of one of the record tables (they share one shape); [data] is the JSON text of the `data` column. */
data class RecordRow(
    val id: UUID,
    val firmId: UUID,
    val clientId: UUID?,
    val version: Int,
    val status: String,
    val data: String,
    val createdAt: Instant,
    val updatedAt: Instant,
)

/** A row of `job_checklist`; [items] is the JSON text of the steps. */
data class ChecklistRow(
    val jobId: UUID,
    val firmId: UUID,
    val version: Int,
    val items: String,
    val updatedAt: Instant,
)
