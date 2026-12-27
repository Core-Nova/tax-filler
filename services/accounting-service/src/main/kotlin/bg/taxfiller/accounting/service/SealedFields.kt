package bg.taxfiller.accounting.service

import bg.taxfiller.accounting.crypto.FieldCipher
import bg.taxfiller.accounting.entity.EntityRecordRow
import bg.taxfiller.accounting.entity.SealedRow
import bg.taxfiller.accounting.mapper.RecordRowMapper
import bg.taxfiller.accounting.model.Stored
import bg.taxfiller.accounting.repository.ResealStore
import bg.taxfiller.accounting.repository.SealedContentStore
import bg.taxfiller.security.envelope.EnvelopeException
import bg.taxfiller.security.rotation.ResealOutcome
import bg.taxfiller.security.rotation.ResealSource
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ObjectNode
import java.util.UUID

/** Which sealed value: the record it belongs to. The binding ties the ciphertext to exactly this row. */
data class SealedRef(
    val firmId: UUID,
    val type: String,
    val id: UUID,
) {
    val binding: String get() = "$firmId|$type|$id"
}

/** Seals and opens whole JSON values of records, in the caller's transaction. */
class SealedValues(
    private val store: SealedContentStore,
    private val cipher: FieldCipher,
    val json: ObjectMapper,
) {
    fun put(
        ref: SealedRef,
        value: Any,
    ) = store.put(SealedRow(ref.firmId, ref.type, ref.id, cipher.seal(json.writeValueAsString(value), ref.binding)))

    fun <T : Any> find(
        ref: SealedRef,
        type: Class<T>,
    ): T? = all(ref.firmId, ref.type, listOf(ref.id), type)[ref.id]

    fun <T : Any> all(
        firmId: UUID,
        recordType: String,
        ids: Collection<UUID>,
        type: Class<T>,
    ): Map<UUID, T> =
        store.find(firmId, recordType, ids).mapValues { (id, sealed) ->
            json.readValue(cipher.open(sealed, SealedRef(firmId, recordType, id).binding), type)
        }

    fun delete(ref: SealedRef) = store.delete(ref.firmId, ref.type, ref.id)
}

/**
 * Records of [type] some of whose fields ([sealed]) are personal: those are taken out of the JSON column and kept sealed.
 * [plain] reads a row without opening anything (for lists): the sealed fields then have their defaults.
 */
class SealedRecords<T : Any>(
    private val type: String,
    private val rows: RecordRowMapper<T>,
    private val sealed: Set<String>,
    private val values: SealedValues,
) {
    fun plain(row: EntityRecordRow): Stored<T> = rows.toModel(row)

    fun open(row: EntityRecordRow): Stored<T> = open(row.firmId, listOf(row)).single()

    fun open(
        firmId: UUID,
        list: List<EntityRecordRow>,
    ): List<Stored<T>> {
        if (sealed.isEmpty()) return list.map(rows::toModel)
        val opened = values.all(firmId, type, list.map { it.id }, ObjectNode::class.java)
        return list.map { row ->
            val data = values.json.readTree(row.data) as ObjectNode
            opened[row.id]?.let { data.setAll<ObjectNode>(it) }
            rows.toModel(row.copy(data = values.json.writeValueAsString(data)))
        }
    }

    /** The row to store for [record]; its sealed fields are written here. */
    fun seal(record: Stored<T>): EntityRecordRow {
        val row = rows.toRow(record)
        if (sealed.isEmpty()) return row
        val data = values.json.readTree(row.data) as ObjectNode
        val hidden = values.json.createObjectNode()
        sealed.forEach { field -> data.remove(field)?.let { hidden.set<ObjectNode>(field, it) } }
        values.put(SealedRef(record.firmId, type, record.id), hidden)
        return row.copy(data = values.json.writeValueAsString(data))
    }

    fun forget(record: Stored<T>) = values.delete(SealedRef(record.firmId, type, record.id))
}

/**
 * Moves `sealed_content` to the active field key: each row is opened with the key it names and sealed again with the
 * active one in its firm's transaction, only if nobody changed it meanwhile.
 */
class SealedContentReseal(
    private val store: ResealStore,
    private val cipher: FieldCipher,
    private val transactions: FirmTransactions,
) : ResealSource<SealedRow> {
    override val name = "sealed_content"

    override fun due(
        activeKeyId: String,
        after: SealedRow?,
        limit: Int,
    ): List<SealedRow> = transactions.withoutFirm { store.due(activeKeyId, after, limit) }

    override fun usage(): Map<String, Long> = transactions.withoutFirm { store.usage() }

    override fun reseal(
        row: SealedRow,
        activeKeyId: String,
    ): ResealOutcome {
        val binding = SealedRef(row.firmId, row.recordType, row.recordId).binding
        val plain =
            try {
                cipher.open(row.value, binding)
            } catch (_: EnvelopeException) {
                return ResealOutcome.UNREADABLE
            }
        val sealed = cipher.seal(plain, binding)
        val replaced = transactions.inFirm(row.firmId) { store.replace(row, sealed) }
        return if (replaced) ResealOutcome.RESEALED else ResealOutcome.CHANGED
    }
}
