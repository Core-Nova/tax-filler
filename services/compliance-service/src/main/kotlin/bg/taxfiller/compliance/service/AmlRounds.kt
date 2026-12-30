package bg.taxfiller.compliance.service

import bg.taxfiller.compliance.entity.AmlRoundRow
import bg.taxfiller.compliance.model.AmlFileKind
import bg.taxfiller.compliance.model.AmlRound
import bg.taxfiller.compliance.model.Caller
import bg.taxfiller.compliance.model.StoredRecord
import bg.taxfiller.compliance.repository.RoundStore
import com.fasterxml.jackson.databind.node.ObjectNode
import java.time.Instant
import java.util.UUID

/**
 * The earlier review rounds of an AML file. A re-review works on the same file, so the round before it (answers,
 * checks, owners, documents, rating, who prepared and approved it and when) is first kept here as it stood, whole and
 * sealed with the field key like the file's own answers (`sealed_content`, type `aml_round`, so a key rotation covers
 * it). It is only read afterwards, and deleted with the file. How long the file is kept is the file's own matter and
 * is not part of a round.
 */
class AmlRounds(
    private val store: RoundStore,
    private val transactions: FirmTransactions,
    val sealed: SealedFields,
) {
    /** Keeps [file] (as stored, its sealed fields not opened) as its next round; in the transaction of the move. */
    fun close(
        file: StoredRecord,
        caller: Caller,
        at: Instant,
    ) {
        val opened = sealed.reveal(AmlFileKind, listOf(file)).first().data
        val snapshot = opened.deepCopy().apply { remove(NOT_OF_THE_ROUND) }
        val number = (store.of(file.firmId, file.id).firstOrNull()?.round ?: 0) + 1
        val row = AmlRoundRow(UUID.randomUUID(), file.firmId, file.id, number, at, caller.actorId)
        store.add(row)
        sealed.put(row.firmId, TYPE, row.id, snapshot)
    }

    /** The closed rounds of file [fileId], newest first; the caller's right to the file was decided before. */
    fun list(
        caller: Caller,
        fileId: UUID,
    ): List<AmlRound> =
        transactions.inFirm(caller.firmId) {
            val rows = store.of(caller.firmId, fileId)
            val contents = sealed.open(caller.firmId, TYPE, rows.map { it.id })
            rows.map { AmlRound(it.round, it.closedAt, it.closedBy, contentOf(contents, it)) }
        }

    /** Deletes every round of a file with its content; in the transaction that deletes the file. */
    fun erase(
        firmId: UUID,
        fileId: UUID,
    ) {
        store.of(firmId, fileId).forEach { sealed.erase(firmId, TYPE, it.id) }
        store.deleteFor(firmId, fileId)
    }

    private fun contentOf(
        contents: Map<UUID, ObjectNode>,
        row: AmlRoundRow,
    ): ObjectNode = contents[row.id] ?: error("review round ${row.id} has no content")

    companion object {
        /** The `record_type` of a round's sealed content. */
        const val TYPE = "aml_round"

        /** The file's own fields that say nothing about the review: the search index and how long the file is kept. */
        private val NOT_OF_THE_ROUND =
            listOf(AmlFileKind.OWNER_INDEX, AmlFileKind.KEEP_UNTIL, AmlFileKind.RETENTION, AmlFileKind.HOLD)
    }
}
