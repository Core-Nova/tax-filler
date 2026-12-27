package bg.taxfiller.accounting.entity

import java.time.Instant
import java.util.UUID

/** A row of `accounting_profile`, `vat_period`, `corporate_year` or a payroll table: [data] is the JSON of the record without its sealed fields. */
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

/** A value sealed with the field key [keyId]. */
data class SealedValue(
    val keyId: String,
    val payload: String,
)

/** A row of `sealed_content`: the sealed fields of one record. */
data class SealedRow(
    val firmId: UUID,
    val recordType: String,
    val recordId: UUID,
    val value: SealedValue,
)

/** A row of `payroll_run_input`; what was entered is sealed. */
data class RunInputRow(
    val id: UUID,
    val contractId: UUID,
    val version: Int,
)
