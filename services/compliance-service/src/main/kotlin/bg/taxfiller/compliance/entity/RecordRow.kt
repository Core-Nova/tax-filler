package bg.taxfiller.compliance.entity

import java.time.Instant
import java.util.UUID

/** A row of a record table; [data] is the JSON text of the `data` column (no sealed field is ever in it). */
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

/** A row of `sealed_content`: the personal fields of one record, as JSON sealed with key [keyId]. */
data class SealedRow(
    val firmId: UUID,
    val recordType: String,
    val recordId: UUID,
    val keyId: String,
    val payload: String,
)
