package bg.taxfiller.practice.mapper

import bg.taxfiller.practice.entity.RecordRow
import bg.taxfiller.practice.model.StoredRecord
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ObjectNode

/** Row ↔ model of the record tables: the `data` column is JSON text in the row and a tree in the model. */
class RecordRowMapper(
    private val json: ObjectMapper,
) {
    fun toModel(row: RecordRow): StoredRecord =
        StoredRecord(
            id = row.id,
            firmId = row.firmId,
            clientId = row.clientId,
            version = row.version,
            status = row.status,
            data = json.readTree(row.data) as ObjectNode,
            createdAt = row.createdAt,
            updatedAt = row.updatedAt,
        )

    fun toRow(record: StoredRecord): RecordRow =
        RecordRow(
            id = record.id,
            firmId = record.firmId,
            clientId = record.clientId,
            version = record.version,
            status = record.status,
            data = json.writeValueAsString(record.data),
            createdAt = record.createdAt,
            updatedAt = record.updatedAt,
        )
}
