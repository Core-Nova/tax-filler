package bg.taxfiller.filing.repository

import bg.taxfiller.filing.crypto.EncryptedValue
import bg.taxfiller.filing.entity.CaseHistoryRow
import bg.taxfiller.filing.model.HistoryKind
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import org.springframework.transaction.annotation.Propagation
import org.springframework.transaction.annotation.Transactional
import java.util.UUID

/**
 * The deletes of a withdrawn `health_data` consent (V13) on one case: the health answers with their history entries, the
 * stored computations (their relief lines may reveal a disability) and the rewrite of sealed details history values.
 * Mandatory transaction: the caller bumps the case version in the same one.
 */
@Repository
class HealthDataRepository(
    private val jdbc: JdbcClient,
    private val history: CaseHistoryRepository,
) {
    /** Deletes the answers to [keys] (obsolete ones too); returns how many there were. */
    @Transactional(propagation = Propagation.MANDATORY)
    fun deleteAnswers(
        caseId: UUID,
        keys: Set<String>,
    ): Int =
        keys.sumOf { key ->
            jdbc.sql("delete from answer where case_id = ? and question_key = ?").params(caseId, key).update()
        }

    /** Deletes the history entries that carry values of the answers to [keys]: set, cleared and obsoleted. */
    @Transactional(propagation = Propagation.MANDATORY)
    fun deleteAnswerHistory(
        caseId: UUID,
        keys: Set<String>,
    ): Int =
        keys.sumOf { key ->
            jdbc
                .sql("delete from case_history where case_id = ? and subject = ? and kind in (?, ?, ?)")
                .params(caseId, key, ANSWER_SET, ANSWER_CLEARED, ANSWER_OBSOLETED)
                .update()
        }

    /** The `details_changed` entries of the case, values still sealed. */
    fun detailsHistory(caseId: UUID): List<CaseHistoryRow> = history.forCase(caseId).filter { it.kind == HistoryKind.DETAILS_CHANGED.wire }

    /** Replaces the sealed values of one history entry (a redaction: the entry keeps its place, actor and time). */
    @Transactional(propagation = Propagation.MANDATORY)
    fun replaceHistoryValues(
        entryId: UUID,
        old: EncryptedValue?,
        new: EncryptedValue?,
    ) {
        jdbc
            .sql("update case_history set old_enc = ?, old_kid = ?, new_enc = ?, new_kid = ? where id = ?")
            .params(old?.payload, old?.keyId, new?.payload, new?.keyId, entryId)
            .update()
    }

    /** Deletes every stored computation of the case; the next read computes again without the health data. */
    @Transactional(propagation = Propagation.MANDATORY)
    fun deleteComputations(caseId: UUID): Int = jdbc.sql("delete from computation where case_id = ?").param(caseId).update()

    private companion object {
        val ANSWER_SET = HistoryKind.ANSWER_SET.wire
        val ANSWER_CLEARED = HistoryKind.ANSWER_CLEARED.wire
        val ANSWER_OBSOLETED = HistoryKind.ANSWER_OBSOLETED.wire
    }
}
