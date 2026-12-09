package bg.taxfiller.conversation.service

import bg.taxfiller.conversation.entity.SealedRow
import bg.taxfiller.conversation.model.BodyCipher
import bg.taxfiller.conversation.model.RecordKind
import bg.taxfiller.conversation.model.SealedValue
import bg.taxfiller.conversation.model.StoredRecord
import bg.taxfiller.conversation.repository.SealedStore
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ObjectNode
import java.util.Locale
import java.util.UUID

/**
 * The personal fields of records (subjects, addresses, bodies): sealed with the body key into `sealed_content` in the
 * transaction of the change, and opened into a copy of `data` only for a response. The binding (firm, type, id) keeps
 * a sealed value from opening on another record. Values are never logged.
 */
class SealedFields(
    private val store: SealedStore,
    private val cipher: BodyCipher,
    private val json: ObjectMapper,
) {
    /** Seals [values] (the type's sealed fields; nulls left out) for record [id] of [kind] in [firmId]. */
    fun seal(
        kind: RecordKind,
        firmId: UUID,
        id: UUID,
        values: Map<String, Any?>,
    ) {
        val kept = values.filterKeys { it in kind.sealedFields }.filterValues { it != null }
        val sealed = cipher.seal(json.writeValueAsString(kept), binding(firmId, kind.type, id))
        store.put(SealedRow(firmId, kind.type, id, sealed.keyId, sealed.payload))
    }

    /** [records] with their sealed fields put back into `data` (copies; the stored records are not touched). */
    fun reveal(
        kind: RecordKind,
        records: List<StoredRecord>,
    ): List<StoredRecord> {
        if (kind.sealedFields.isEmpty() || records.isEmpty()) return records
        val rows = store.find(records.first().firmId, kind.type, records.map { it.id })
        return records.map { record ->
            val row = rows[record.id] ?: return@map record
            val opened = cipher.open(SealedValue(row.keyId, row.payload), binding(row.firmId, row.recordType, row.recordId))
            val data = record.data.deepCopy()
            data.setAll<ObjectNode>(json.readTree(opened) as ObjectNode)
            record.copy(data = data)
        }
    }

    /** The search index of an e-mail address (lower case): finds a sender without storing the address in the clear. */
    fun addressIndex(address: String): String = cipher.index(address.trim().lowercase(Locale.ROOT))

    private fun binding(
        firmId: UUID,
        type: String,
        id: UUID,
    ): String = "$firmId|$type|$id"
}
