package bg.taxfiller.compliance.service

import bg.taxfiller.compliance.crypto.FieldCipherException
import bg.taxfiller.compliance.entity.SealedRow
import bg.taxfiller.compliance.model.AmlFileKind
import bg.taxfiller.compliance.model.FieldCipher
import bg.taxfiller.compliance.model.SealedValue
import bg.taxfiller.compliance.repository.ResealStore
import bg.taxfiller.security.rotation.ResealOutcome
import bg.taxfiller.security.rotation.ResealSource
import com.fasterxml.jackson.databind.ObjectMapper
import java.util.Locale

/**
 * Moves `sealed_content` to the active field key (P07). Each row is opened with the key it names and sealed again with
 * the active one in its firm's transaction, compare-and-set on the stored payload; in the same transaction an AML
 * file's `ownerIndex` (keyed indexes of the owners' names and identifiers) is recomputed under the active key, so once
 * no row names an old key, no index does either and the old key can be retired. Searches meanwhile match the index
 * under every configured key ([SealedFields.textIndexes]), so a rotation never hides a file.
 */
class SealedContentReseal(
    private val store: ResealStore,
    private val cipher: FieldCipher,
    private val transactions: FirmTransactions,
    private val json: ObjectMapper,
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
        if (row.keyId == activeKeyId) return ResealOutcome.CHANGED
        val binding = "${row.firmId}|${row.recordType}|${row.recordId}"
        val plain =
            try {
                cipher.open(SealedValue(row.keyId, row.payload), binding)
            } catch (_: FieldCipherException) {
                return ResealOutcome.UNREADABLE
            }
        val sealed = cipher.seal(plain, binding)
        return transactions.inFirm(row.firmId) {
            if (!store.replace(row, sealed.keyId, sealed.payload)) return@inFirm ResealOutcome.CHANGED
            if (row.recordType == AmlFileKind.type) {
                val indexes = ownerIndexes(plain)
                store.setIndex(AmlFileKind.table, row.firmId, row.recordId, AmlFileKind.OWNER_INDEX, json.writeValueAsString(indexes))
            }
            ResealOutcome.RESEALED
        }
    }

    /** As [AmlFileRules] derives them: every owner's non-blank name and identifier, trimmed and lower case. */
    private fun ownerIndexes(plain: String): List<String> =
        json
            .readTree(plain)
            .path(AmlFileKind.OWNERS)
            .flatMap { owner -> listOf(owner.path(AmlFileRules.NAME), owner.path(AmlFileRules.IDENTIFIER)) }
            .filter { it.isTextual && it.asText().isNotBlank() }
            .map { cipher.index(it.asText().trim().lowercase(Locale.ROOT)) }
            .distinct()
}
