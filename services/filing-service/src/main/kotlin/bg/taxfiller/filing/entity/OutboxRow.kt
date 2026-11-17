package bg.taxfiller.filing.entity

import java.util.UUID

/** One row of `outbox_event` that is waiting to be published. */
data class OutboxRow(
    val id: UUID,
    val subject: String,
    val payload: String,
    val attempts: Int,
)
