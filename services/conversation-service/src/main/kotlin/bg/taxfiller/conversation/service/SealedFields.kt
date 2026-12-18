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
    ) = sealAs(kind.type, firmId, id, values.filterKeys { it in kind.sealedFields })

    /** Seals [values] (nulls left out) as the personal fields of [type] [id] (a comment's text), replacing what was sealed. */
    fun sealAs(
        type: String,
        firmId: UUID,
        id: UUID,
        values: Map<String, Any?>,
    ) {
        val kept = values.filterValues { it != null }
        val sealed = cipher.seal(json.writeValueAsString(kept), binding(firmId, type, id))
        store.put(SealedRow(firmId, type, id, sealed.keyId, sealed.payload))
    }

    /** The opened personal fields of [ids] of [type], by id (a record with none sealed is left out). */
    fun open(
        type: String,
        firmId: UUID,
        ids: Collection<UUID>,
    ): Map<UUID, ObjectNode> =
        store.find(firmId, type, ids).mapValues { (_, row) ->
            json.readTree(cipher.open(SealedValue(row.keyId, row.payload), binding(row.firmId, row.recordType, row.recordId))) as ObjectNode
        }

    /** Erases what was sealed for [type] [id] (a deleted comment's text): it cannot be opened again. */
    fun erase(
        type: String,
        firmId: UUID,
        id: UUID,
    ) = store.delete(firmId, type, id)

    /** [records] with their sealed fields put back into `data` (copies; the stored records are not touched). */
    fun reveal(
        kind: RecordKind,
        records: List<StoredRecord>,
    ): List<StoredRecord> {
        if (kind.sealedFields.isEmpty() || records.isEmpty()) return records
        val opened = open(kind.type, records.first().firmId, records.map { it.id })
        return records.map { record ->
            val values = opened[record.id] ?: return@map record
            val data = record.data.deepCopy()
            data.setAll<ObjectNode>(values)
            record.copy(data = data)
        }
    }

    /** The search index of an e-mail address (lower case): finds a sender without storing the address in the clear. */
    fun addressIndex(address: String): String = textIndex(address)

    /** The search index of a whole text (trimmed, lower case): a thread's subject is found by it, never stored in the clear. */
    fun textIndex(text: String): String = cipher.index(normalised(text))

    /** [addressIndex] under every configured key: what a search matches while a key rotation is under way (P07). */
    fun addressIndexes(address: String): List<String> = textIndexes(address)

    /** [textIndex] under every configured key, the active one first. */
    fun textIndexes(text: String): List<String> = cipher.indexes(normalised(text))

    private fun normalised(text: String): String = text.trim().lowercase(Locale.ROOT)

    private fun binding(
        firmId: UUID,
        type: String,
        id: UUID,
    ): String = "$firmId|$type|$id"
}
