package bg.taxfiller.accounting.entity

import java.time.Instant
import java.util.UUID

/** A row of `accounting_profile` or `vat_period`: [data] is the record's JSON. */
data class EntityRecordRow(
    val id: UUID,
    val firmId: UUID,
    val clientId: UUID,
    val entityId: UUID,
    val version: Int,
    val status: String,
    val data: String,
    val createdAt: Instant,
    val updatedAt: Instant,
)

/** A row of `client_status`: what practice-service last reported and since when. */
data class ClientStatusRow(
    val status: String,
    val since: Instant,
)
