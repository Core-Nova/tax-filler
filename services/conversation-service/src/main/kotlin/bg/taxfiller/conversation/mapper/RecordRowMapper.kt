package bg.taxfiller.conversation.mapper

import bg.taxfiller.conversation.entity.RecordRow
import bg.taxfiller.conversation.model.StoredRecord
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ObjectNode

/** Row ↔ model of the record tables: JSON text in the row, a tree in the model. */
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
