package bg.taxfiller.filing.service

import bg.taxfiller.filing.crypto.EncryptedValue
import bg.taxfiller.filing.crypto.FieldCipher
import bg.taxfiller.filing.crypto.FieldCipherException
import bg.taxfiller.filing.crypto.TaxpayerKeys
import bg.taxfiller.filing.repository.SealedColumnRepository
import bg.taxfiller.filing.repository.SealedRow
import bg.taxfiller.filing.repository.SealedTable
import org.slf4j.LoggerFactory
import java.util.UUID

/** One step of the walk through a table: how many rows were re-sealed and where the next step starts (null: done). */
data class ResealStep(
    val resealed: Int,
    val next: UUID?,
)

/**
 * The background half of moving sealed values to the taxpayers' data keys (AC09); the lazy half is every save, which
 * seals with the key the flag picks. A row is re-sealed when one of its values is not sealed with the key its taxpayer's
 * values are written with now: the DEK while flag `privacy.taxpayer_keys` is on for them, else the active service-wide
 * field key (so the same job also moves values off a retired FILING_FIELD_KEYS key, P07). All values of the row are
 * sealed again together (the CY10 trigger clears a details document that an update leaves unchanged). Compare-and-set:
 * a row saved meanwhile is left for the next walk. Logs counts only.
 */
class TaxpayerResealService(
    private val repository: SealedColumnRepository,
    private val cipher: FieldCipher,
    private val keys: TaxpayerKeyService,
    private val activeFieldKeyId: String,
) {
    private val log = LoggerFactory.getLogger(TaxpayerResealService::class.java)

    /** The tables walked, by name. */
    val tables: List<String> get() = repository.tables.map { it.name }

    /** Re-seals what is due among up to [limit] rows of [tableName] after [after]. */
    fun step(
        tableName: String,
        after: UUID,
        limit: Int,
    ): ResealStep {
        val table = repository.tables.first { it.name == tableName }
        val rows = repository.rowsNotOnDataKeys(table, after, limit)
        var resealed = 0
        var unreadable = 0
        rows.filter { due(it) }.forEach { row ->
            try {
                if (repository.replace(table, row, resealed(table, row))) resealed++
            } catch (_: FieldCipherException) {
                unreadable++
            }
        }
        if (resealed > 0 || unreadable > 0) {
            log.info("sealed values moved table={} rows={} unreadable={}", tableName, resealed, unreadable)
        }
        return ResealStep(resealed, if (rows.size < limit) null else rows.last().key)
    }

    /** Walks every table to its end, [limit] rows at a time; returns the rows re-sealed (tests and the runbook). */
    fun resealAll(limit: Int): Int =
        repository.tables.sumOf { table ->
            var total = 0
            var cursor: UUID? = START
            while (cursor != null) {
                val step = step(table.name, cursor, limit)
                total += step.resealed
                cursor = step.next
            }
            total
        }

    private fun due(row: SealedRow): Boolean {
        val target = if (keys.usesDataKey(row.taxpayerId)) TaxpayerKeys.DEK_KEY_ID else activeFieldKeyId
        return row.values.values.any { it != null && it.keyId != target }
    }

    private fun resealed(
        table: SealedTable,
        row: SealedRow,
    ): Map<String, EncryptedValue?> =
        table.columns.associateWith { name ->
            val column = "${name}_enc"
            row.values[name]?.let { cipher.encrypt(cipher.decrypt(it, row.caseId, column), row.caseId, column) }
        }

    companion object {
        /** The cursor of a walk from the start. */
        val START: UUID = UUID(0L, 0L)
    }
}
