package bg.taxfiller.work.mapper

import bg.taxfiller.work.entity.ChecklistRow
import bg.taxfiller.work.entity.RecordRow
import bg.taxfiller.work.model.ChecklistStep
import bg.taxfiller.work.model.StoredChecklist
import bg.taxfiller.work.model.StoredRecord
import com.fasterxml.jackson.core.type.TypeReference
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ObjectNode

/** Row ↔ model of the record tables and checklists: JSON text in the row, a tree or a list in the model. */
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

    fun toModel(row: ChecklistRow): StoredChecklist =
        StoredChecklist(row.jobId, row.firmId, row.version, json.readValue(row.items, STEPS), row.updatedAt)

    fun toRow(checklist: StoredChecklist): ChecklistRow =
        ChecklistRow(checklist.jobId, checklist.firmId, checklist.version, json.writeValueAsString(checklist.steps), checklist.updatedAt)

    private companion object {
        val STEPS = object : TypeReference<List<ChecklistStep>>() {}
    }
}
