package bg.taxfiller.identity.service

import bg.taxfiller.identity.repository.SealedColumns
import bg.taxfiller.identity.repository.SealedColumnsRepository
import bg.taxfiller.identity.repository.SealedColumnsRow
import bg.taxfiller.messaging.TransactionRunner
import bg.taxfiller.security.envelope.EnvelopeException
import bg.taxfiller.security.rotation.ResealOutcome
import bg.taxfiller.security.rotation.ResealSource

/** Opens one stored value of a row and seals it again with the active key ([rowId] is the row's id, for associated data). */
fun interface Resealer {
    fun reseal(
        rowId: String,
        value: String,
    ): String
}

/**
 * Moves the values of one [SealedColumns] table to the active key (P07): TOTP secrets and managed clients' fields to the
 * active MFA key, signing keys' private halves to the active KEK. Every value of a row is sealed again together and
 * written only if the row still holds what was read (compare-and-set), so a value changed meanwhile is left for the
 * next walk. Idempotent: a row whose values all name the active key is never due. Nothing is done while no key list is
 * configured (the active key is the legacy one). Never logs a value.
 */
class SealedColumnReseal(
    private val spec: SealedColumns,
    private val repository: SealedColumnsRepository,
    private val resealer: Resealer,
    private val tx: TransactionRunner,
) : ResealSource<SealedColumnsRow> {
    override val name: String = spec.table

    override fun due(
        activeKeyId: String,
        after: SealedColumnsRow?,
        limit: Int,
    ): List<SealedColumnsRow> = if (activeKeyId == RotatingSealer.LEGACY) emptyList() else repository.due(spec, activeKeyId, after, limit)

    override fun usage(): Map<String, Long> = repository.usage(spec)

    override fun reseal(
        row: SealedColumnsRow,
        activeKeyId: String,
    ): ResealOutcome {
        val values =
            try {
                row.values.mapValues { (_, value) -> value?.let { resealer.reseal(row.id, it) } }
            } catch (_: EnvelopeException) {
                return ResealOutcome.UNREADABLE
            } catch (_: KeyWrapException) {
                return ResealOutcome.UNREADABLE
            }
        return if (tx.inTransaction { repository.replace(spec, row, values) }) ResealOutcome.RESEALED else ResealOutcome.CHANGED
    }
}
