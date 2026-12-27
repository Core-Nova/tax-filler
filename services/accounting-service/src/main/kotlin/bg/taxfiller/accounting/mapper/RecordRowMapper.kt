package bg.taxfiller.accounting.mapper

import bg.taxfiller.accounting.entity.EntityRecordRow
import bg.taxfiller.accounting.model.Stored
import com.fasterxml.jackson.databind.ObjectMapper

/** Turns rows whose own fields are one JSON column into records and back; one instance per record class [T]. */
class RecordRowMapper<T : Any>(
    private val json: ObjectMapper,
    private val dataClass: Class<T>,
) {
    fun toModel(row: EntityRecordRow): Stored<T> =
        Stored(
            row.id,
            row.firmId,
            row.clientId,
            row.entityId,
            row.version,
            row.status,
            json.readValue(row.data, dataClass),
            row.createdAt,
            row.updatedAt,
        )

    fun toRow(record: Stored<T>): EntityRecordRow =
        EntityRecordRow(
            record.id,
            record.firmId,
            record.clientId,
            record.entityId,
            record.version,
            record.status,
            json.writeValueAsString(record.data),
            record.createdAt,
            record.updatedAt,
        )
}
