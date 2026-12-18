package bg.taxfiller.compliance.service

import bg.taxfiller.compliance.entity.SealedRow
import bg.taxfiller.compliance.model.FieldCipher
import bg.taxfiller.compliance.model.RecordKind
import bg.taxfiller.compliance.model.SealedValue
import bg.taxfiller.compliance.model.StoredRecord
import bg.taxfiller.compliance.repository.SealedStore
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ObjectNode
import java.util.Locale
import java.util.UUID

/**
 * The personal fields of records (risk answers, beneficial owners with their identifiers and dates of birth): sealed
 * with the field key into `sealed_content` in the transaction of the change, and opened into a copy of `data` only
 * for a response or a change. The binding (firm, type, id) keeps a sealed value from opening on another record.
 * Values are never logged.
 */
class SealedFields(
    private val store: SealedStore,
    private val cipher: FieldCipher,
    private val json: ObjectMapper,
) {
    /** Seals the [kind]'s sealed fields of [data] (missing and null ones left out) for record [id] in [firmId]. */
    fun seal(
        kind: RecordKind,
        firmId: UUID,
        id: UUID,
        data: ObjectNode,
    ) {
        val kept = json.createObjectNode()
        kind.sealedFields.forEach { field -> data.get(field)?.takeUnless(JsonNode::isNull)?.let { kept.set<JsonNode>(field, it) } }
        val sealed = cipher.seal(json.writeValueAsString(kept), binding(firmId, kind.type, id))
        store.put(SealedRow(firmId, kind.type, id, sealed.keyId, sealed.payload))
    }

    /** Erases what was sealed for [kind] [id] (a deleted draft): it cannot be opened again. */
    fun erase(
        kind: RecordKind,
        firmId: UUID,
        id: UUID,
    ) = store.delete(firmId, kind.type, id)

    /** [records] with their sealed fields put back into `data` (copies; the stored records are not touched). */
    fun reveal(
        kind: RecordKind,
        records: List<StoredRecord>,
    ): List<StoredRecord> {
        if (kind.sealedFields.isEmpty() || records.isEmpty()) return records
        val opened =
            store.find(records.first().firmId, kind.type, records.map { it.id }).mapValues { (_, row) ->
                json.readTree(cipher.open(SealedValue(row.keyId, row.payload), binding(row.firmId, row.recordType, row.recordId)))
            }
        return records.map { record ->
            val values = opened[record.id] as? ObjectNode ?: return@map record
            val data = record.data.deepCopy()
            data.setAll<ObjectNode>(values)
            record.copy(data = data)
        }
    }

    /** The search index of a whole text (trimmed, lower case): an owner's name or identifier, never stored in the clear. */
    fun textIndex(text: String): String = cipher.index(normalised(text))

    /** [textIndex] under every configured key, the active one first: what a search matches during a rotation (P07). */
    fun textIndexes(text: String): List<String> = cipher.indexes(normalised(text))

    private fun normalised(text: String): String = text.trim().lowercase(Locale.ROOT)

    private fun binding(
        firmId: UUID,
        type: String,
        id: UUID,
    ): String = "$firmId|$type|$id"
}
