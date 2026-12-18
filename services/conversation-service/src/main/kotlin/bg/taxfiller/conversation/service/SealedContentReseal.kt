package bg.taxfiller.conversation.service

import bg.taxfiller.conversation.crypto.BodyCipherException
import bg.taxfiller.conversation.entity.SealedRow
import bg.taxfiller.conversation.model.BodyCipher
import bg.taxfiller.conversation.model.MailKind
import bg.taxfiller.conversation.model.SealedValue
import bg.taxfiller.conversation.model.ThreadKind
import bg.taxfiller.conversation.model.TriageItemKind
import bg.taxfiller.conversation.repository.ResealStore
import bg.taxfiller.security.rotation.ResealOutcome
import bg.taxfiller.security.rotation.ResealSource
import com.fasterxml.jackson.databind.ObjectMapper
import java.util.Locale

/**
 * Moves `sealed_content` to the active body key (P07). Each row is opened with the key it names and sealed again with
 * the active one in its firm's transaction, compare-and-set on the stored payload; in the same transaction the
 * record's keyed search index (a triage item's sender, a thread's or a mail's subject) is recomputed under the active
 * key, so once no row names an old key, no index does either and the old key can be retired. Searches meanwhile match
 * the index under every configured key ([SealedFields.textIndexes]), so a rotation never hides a record.
 */
class SealedContentReseal(
    private val store: ResealStore,
    private val cipher: BodyCipher,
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
            } catch (_: BodyCipherException) {
                return ResealOutcome.UNREADABLE
            }
        val sealed = cipher.seal(plain, binding)
        return transactions.inFirm(row.firmId) {
            if (!store.replace(row, sealed.keyId, sealed.payload)) return@inFirm ResealOutcome.CHANGED
            INDEXES[row.recordType]?.let { index ->
                val value = json.readTree(plain).path(index.sealedField).asText("")
                store.setIndex(index.table, row.firmId, row.recordId, index.field, cipher.index(value.trim().lowercase(Locale.ROOT)))
            }
            ResealOutcome.RESEALED
        }
    }

    /** A record type's keyed index: the `data` field that holds it and the sealed field it is computed from. */
    private data class Index(
        val table: String,
        val field: String,
        val sealedField: String,
    )

    private companion object {
        val INDEXES =
            mapOf(
                TriageItemKind.type to Index(TriageItemKind.table, "senderIndex", TriageItemKind.FROM_ADDRESS),
                ThreadKind.type to Index(ThreadKind.table, ThreadKind.SUBJECT_INDEX, ThreadKind.SUBJECT),
                MailKind.type to Index(MailKind.table, MailKind.SUBJECT_INDEX, MailKind.SUBJECT),
            )
    }
}
