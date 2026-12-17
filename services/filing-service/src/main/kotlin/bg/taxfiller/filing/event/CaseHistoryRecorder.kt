package bg.taxfiller.filing.event

import bg.taxfiller.filing.crypto.EncryptedValue
import bg.taxfiller.filing.crypto.FieldCipher
import bg.taxfiller.filing.entity.CaseHistoryRow
import bg.taxfiller.filing.model.HistoryChange
import bg.taxfiller.filing.repository.CaseHistoryRepository
import com.fasterxml.jackson.databind.ObjectMapper
import java.time.Clock
import java.util.UUID

/**
 * Writes one `case_history` entry per change, in the caller's transaction (PV18). Not the outbox: nothing here is
 * published, and the entries hold values, which events never do.
 */
interface CaseHistoryRecorder {
    fun record(change: HistoryChange)
}

/** Seals the old and new value of every change with [FieldCipher] before the row is written; nothing is stored in clear. */
class SealingCaseHistoryRecorder(
    private val history: CaseHistoryRepository,
    private val cipher: FieldCipher,
    private val json: ObjectMapper,
    private val clock: Clock,
    private val roles: ActorRoleSource,
) : CaseHistoryRecorder {
    override fun record(change: HistoryChange) {
        history.append(
            CaseHistoryRow(
                id = UUID.randomUUID(),
                caseId = change.caseId,
                seq = 0,
                kind = change.kind.wire,
                subject = change.subject,
                actorId = change.actor,
                caseVersion = change.caseVersion,
                occurredAt = clock.instant(),
                old = seal(change.old, change.caseId, OLD),
                new = seal(change.new, change.caseId, NEW),
                actorRole = roles.current().wire,
            ),
        )
    }

    private fun seal(
        value: Any?,
        caseId: UUID,
        column: String,
    ): EncryptedValue? = value?.let { cipher.encrypt(json.writeValueAsString(it), caseId, column) }

    companion object {
        /** Part of the associated data of the sealed values: renaming a column makes stored values unreadable. */
        const val OLD = "old_enc"
        const val NEW = "new_enc"
    }
}
