package bg.taxfiller.filing.repository

import bg.taxfiller.filing.crypto.FieldCipher
import bg.taxfiller.filing.event.CaseEventRecorder
import bg.taxfiller.filing.event.CaseHistoryRecorder
import bg.taxfiller.filing.model.CaseStatus
import bg.taxfiller.filing.model.CaseTransitions
import bg.taxfiller.filing.model.HistoryChange
import bg.taxfiller.filing.model.HistoryKind
import bg.taxfiller.filing.model.NewCase
import bg.taxfiller.filing.model.SavedOutcome
import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.filing.model.UsageMarker
import bg.taxfiller.web.ConflictException
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import org.springframework.transaction.annotation.Propagation
import org.springframework.transaction.annotation.Transactional
import java.time.Instant
import java.util.UUID

/** The `tax_case` and `answer` tables: a case, its answers, its version, status and approval marks. */
@Repository
class CaseRepository(
    private val jdbc: JdbcClient,
    private val json: ObjectMapper,
    private val events: CaseEventRecorder,
    private val cipher: FieldCipher,
    private val history: CaseHistoryRecorder,
) {
    private val rows = TaxCaseRows(cipher)
    private val values = AnswerValues(cipher, json)

    /**
     * Creates the original case of this taxpayer in [new]'s country and year, pinned to its pack version and currency
     * (from the registry, CY09), or returns the one that already exists (which keeps its own).
     */
    @Transactional
    fun findOrCreate(
        taxpayerId: UUID,
        new: NewCase,
        workspaceId: UUID? = null,
    ): TaxCase = findOrCreateTracked(taxpayerId, new, workspaceId).first

    /**
     * Like [findOrCreate]; the flag is true only for the call that created the case (which also records `case.created`).
     * [workspaceId]: the workspace that holds a managed taxpayer's new case (AC06); an existing case keeps its own.
     */
    @Transactional
    fun findOrCreateTracked(
        taxpayerId: UUID,
        new: NewCase,
        workspaceId: UUID? = null,
    ): Pair<TaxCase, Boolean> {
        val inserted =
            jdbc
                .sql(
                    """
                    insert into tax_case (id, taxpayer_id, country, tax_year, currency, pack_version, workspace_id)
                    values (?, ?, ?, ?, ?, ?, ?)
                    on conflict (taxpayer_id, country, tax_year) where kind = 'original' do nothing
                    """.trimIndent(),
                ).params(UUID.randomUUID(), taxpayerId, new.country, new.taxYear, new.currency, new.packVersion, workspaceId)
                .update() == 1
        val case = currentOf(taxpayerId, new.country, new.taxYear)!!
        if (inserted) events.created(case)
        return case to inserted
    }

    /**
     * The return of this taxpayer, country and year the person works on (PV20): the newest correction that was not
     * abandoned, else the original. Null when the jurisdiction has no case.
     */
    fun currentOf(
        taxpayerId: UUID,
        country: String,
        taxYear: Int,
    ): TaxCase? =
        jdbc
            .sql(
                """
                select * from tax_case
                 where taxpayer_id = ? and country = ? and tax_year = ? and (kind = 'original' or status <> 'abandoned')
                 order by case when kind = 'corrective' then 0 else 1 end, created_at desc, id
                 limit 1
                """.trimIndent(),
            ).params(taxpayerId, country, taxYear)
            .query(rows::map)
            .optional()
            .orElse(null)

    /** True for exactly one caller per case and marker: the one that may publish the "first ..." usage event. */
    fun claimFirst(
        caseId: UUID,
        marker: UsageMarker,
    ): Boolean =
        jdbc
            .sql("update tax_case set ${columnOf(marker)} = now() where id = ? and ${columnOf(marker)} is null")
            .param(caseId)
            .update() == 1

    fun find(id: UUID): TaxCase? =
        jdbc
            .sql("select * from tax_case where id = ?")
            .param(id)
            .query(rows::map)
            .optional()
            .orElse(null)

    fun listFor(taxpayerId: UUID): List<TaxCase> =
        jdbc
            .sql("select * from tax_case where taxpayer_id = ? order by tax_year desc, country, created_at desc, id")
            .param(taxpayerId)
            .query(rows::map)
            .list()

    fun answers(caseId: UUID): Map<String, Any?> =
        jdbc
            .sql("select question_key, ${AnswerValues.SELECTED} from answer where case_id = ? and obsolete_at is null")
            .param(caseId)
            .query { rs, _ -> rs.getString("question_key") to values.read(rs, caseId) }
            .list()
            .toMap()

    /**
     * Saves an answer and bumps the case version. With [expectedVersion] the write succeeds only if
     * nobody else changed the case in between; returns the new version, or null on a conflict.
     * A case past `in_progress` drops back to it in the same transaction (see [bumpAndDrop]); so is the history entry.
     */
    @Transactional
    fun saveAnswer(
        caseId: UUID,
        key: String,
        value: Any,
        answeredBy: UUID,
        expectedVersion: Int?,
    ): Int? {
        val bumped = bumpAndDrop(caseId, expectedVersion, null, answeredBy) ?: return null
        writeAnswer(caseId, key, value, answeredBy, bumped)
        return bumped
    }

    /**
     * Stores one answer (clearing an obsolete mark) and writes its `answer_set` history entry at [version], without
     * moving the version: the caller has already bumped it in the same transaction ([saveAnswer]; a restore, PV19).
     * The answer of a firm's client's case is sealed (AF57, [AnswerValues]); `value` then stays null.
     */
    @Transactional(propagation = Propagation.MANDATORY)
    fun writeAnswer(
        caseId: UUID,
        key: String,
        value: Any,
        answeredBy: UUID,
        version: Int,
    ) {
        val before = storedAnswer(caseId, key)
        val stored = values.store(caseId, value, isFirmClient(caseId))
        jdbc
            .sql(
                """
                insert into answer (case_id, question_key, value, value_enc, value_kid, answered_by)
                values (?, ?, ?::jsonb, ?, ?, ?)
                on conflict (case_id, question_key)
                do update set value = excluded.value, value_enc = excluded.value_enc, value_kid = excluded.value_kid,
                              answered_by = excluded.answered_by, answered_at = now(), obsolete_at = null
                """.trimIndent(),
            ).params(caseId, key, stored.plain, stored.sealed?.payload, stored.sealed?.keyId, answeredBy)
            .update()
        history.record(HistoryChange(caseId, HistoryKind.ANSWER_SET, key, answeredBy, version, before, value))
    }

    private fun storedAnswer(
        caseId: UUID,
        key: String,
    ): Any? =
        jdbc
            .sql("select ${AnswerValues.SELECTED} from answer where case_id = ? and question_key = ?")
            .params(caseId, key)
            .query { rs, _ -> values.read(rs, caseId) }
            .optional()
            .orElse(null)

    /** True for a firm's client's case (AF57): its answers are sealed. */
    private fun isFirmClient(caseId: UUID): Boolean =
        jdbc
            .sql("select firm_id is not null from tax_case where id = ?")
            .param(caseId)
            .query(Boolean::class.java)
            .optional()
            .orElse(false)

    /**
     * Bumps the case version for a data write by [actor]; with [expectedVersion] only if nobody else changed the
     * case. Null on a conflict. A case that was ready, prepared, awaiting approval or approved drops to `in_progress`.
     */
    @Transactional
    fun bumpVersion(
        caseId: UUID,
        expectedVersion: Int?,
        actor: UUID,
    ): Int? = bumpAndDrop(caseId, expectedVersion, null, actor)

    /**
     * The one place a data write moves the version. Locks the row, refuses a case whose data is frozen or over
     * (409 `case_not_editable`), bumps the version and, for statuses in [CaseTransitions.DROPS_ON_CHANGE], sets
     * `in_progress` and records `case.status_changed` in the same transaction.
     */
    private fun bumpAndDrop(
        caseId: UUID,
        expectedVersion: Int?,
        rulePackVersion: String?,
        actor: UUID,
    ): Int? {
        val locked = lockForUpdate(caseId) ?: return null
        val from = CaseStatus.fromWire(locked.status)
        if (from != null && !from.dataEditable) throw ConflictException("case_not_editable", "This return can no longer be changed")
        val drops = from in CaseTransitions.DROPS_ON_CHANGE
        val status = if (drops) CaseStatus.IN_PROGRESS.wire else locked.status
        val version =
            jdbc
                .sql(
                    """
                    update tax_case set version = version + 1, updated_at = now(), status = ?,
                           rule_pack_version = coalesce(?, rule_pack_version),
                           pack_version = coalesce(pack_version, ?)
                     where id = ? and (?::integer is null or version = ?)
                    returning version
                    """.trimIndent(),
                ).params(status, rulePackVersion, rulePackVersion, caseId, expectedVersion, expectedVersion)
                .query(Int::class.java)
                .optional()
                .orElse(null) ?: return null
        if (drops && from != null) {
            clearApprovalMarks(caseId)
            events.statusChanged(locked, from, CaseStatus.IN_PROGRESS, version, actor)
            recordStatus(caseId, from, CaseStatus.IN_PROGRESS, version, actor)
        }
        return version
    }

    /**
     * Moves the version of an abandoned case whose health data were deleted (its data cannot be edited, [bumpVersion]
     * refuses it). Status and `updated_at` stay: the draft purge counts from the person's own last change. Null when the
     * case is not abandoned.
     */
    @Transactional(propagation = Propagation.MANDATORY)
    fun bumpAbandonedVersion(caseId: UUID): Int? =
        jdbc
            .sql("update tax_case set version = version + 1 where id = ? and status = ? returning version")
            .params(caseId, CaseStatus.ABANDONED.wire)
            .query(Int::class.java)
            .optional()
            .orElse(null)

    /** Writes a history entry (PV18) in the caller's transaction, for changes whose data this repository does not store itself. */
    fun recordHistory(change: HistoryChange) = history.record(change)

    /** Writes the history entry of a status move (PV18) in the transaction of the move; the status values carry no personal data. */
    fun recordStatus(
        caseId: UUID,
        from: CaseStatus,
        to: CaseStatus,
        version: Int,
        actor: UUID,
    ) {
        history.record(HistoryChange(caseId, HistoryKind.STATUS_CHANGED, STATUS, actor, version, from.wire, to.wire))
    }

    /** Reads the case and holds its row lock until the surrounding transaction ends. */
    fun lockForUpdate(id: UUID): TaxCase? =
        jdbc
            .sql("select * from tax_case where id = ? for update")
            .param(id)
            .query(rows::map)
            .optional()
            .orElse(null)

    /**
     * Moves the status from [from] to [to] without touching the version and sets the status note to [note] (null clears
     * it); false when the status was no longer [from]. The note is sealed with [FieldCipher] before it is stored.
     */
    fun setStatus(
        caseId: UUID,
        from: CaseStatus,
        to: CaseStatus,
        note: String? = null,
    ): Boolean {
        val sealed = note?.let { cipher.encrypt(it, caseId, TaxCaseRows.STATUS_NOTE) }
        return jdbc
            .sql(
                "update tax_case set status = ?, status_note_enc = ?, status_note_kid = ?, updated_at = now() where id = ? and status = ?",
            ).params(to.wire, sealed?.payload, sealed?.keyId, caseId, from.wire)
            .update() == 1
    }

    /**
     * Records the approval step of a status move (N07): sending to the client sets `prepared_*` and clears an old
     * approval, approving sets `approved_*`, a move back to `in_progress` (the client's send-back) clears both; marking
     * the return filed sets `filed_*` (PV20).
     */
    fun markApproval(
        caseId: UUID,
        to: CaseStatus,
        actor: UUID,
        at: Instant,
    ) {
        val stamp = java.sql.Timestamp.from(at)
        when (to) {
            CaseStatus.AWAITING_CLIENT_APPROVAL ->
                jdbc
                    .sql("update tax_case set prepared_by = ?, prepared_at = ?, approved_by = null, approved_at = null where id = ?")
                    .params(actor, stamp, caseId)
                    .update()
            CaseStatus.APPROVED ->
                jdbc.sql("update tax_case set approved_by = ?, approved_at = ? where id = ?").params(actor, stamp, caseId).update()
            CaseStatus.FILED ->
                jdbc.sql("update tax_case set filed_by = ?, filed_at = ? where id = ?").params(actor, stamp, caseId).update()
            CaseStatus.IN_PROGRESS -> clearApprovalMarks(caseId)
            else -> Unit
        }
    }

    private fun clearApprovalMarks(caseId: UUID) {
        jdbc
            .sql("update tax_case set prepared_by = null, prepared_at = null, approved_by = null, approved_at = null where id = ?")
            .param(caseId)
            .update()
    }

    /**
     * Remembers the pack version the engine now answers the case with (QX04); the case version is not bumped (nobody's
     * data changed). A case without a pin (opened before CY09 and never stamped) is pinned to it here; a pinned case
     * keeps its pin.
     */
    fun setRulePackVersion(
        caseId: UUID,
        rulePackVersion: String,
    ) {
        jdbc
            .sql("update tax_case set rule_pack_version = ?, pack_version = coalesce(pack_version, ?) where id = ?")
            .params(rulePackVersion, rulePackVersion, caseId)
            .update()
    }

    /**
     * Saves where the interview ended (or clears it with null). The case version is not bumped: it is derived
     * from the answers. Nothing is written when the stored value already is [outcome].
     */
    fun setOutcome(
        caseId: UUID,
        outcome: SavedOutcome?,
    ) {
        jdbc
            .sql(
                """
                update tax_case set outcome_key = ?, outcome_reason = ?, outcome_question = ?, outcome_pack_version = ?
                where id = ? and (outcome_key, outcome_reason, outcome_question, outcome_pack_version)
                    is distinct from (?::text, ?::text, ?::text, ?::text)
                """.trimIndent(),
            ).params(
                outcome?.key,
                outcome?.reason,
                outcome?.questionKey,
                outcome?.packVersion,
                caseId,
                outcome?.key,
                outcome?.reason,
                outcome?.questionKey,
                outcome?.packVersion,
            ).update()
    }

    /**
     * PV17: answers that no longer apply are kept, marked obsolete and left out of [answers]; nothing is deleted. Each
     * newly marked answer writes an `answer_obsoleted` history entry (PV18) with its value.
     */
    @Transactional
    fun markAnswersObsolete(
        caseId: UUID,
        keys: Collection<String>,
        actor: UUID,
    ) {
        keys.forEach { key ->
            val before = storedAnswer(caseId, key)
            val marked =
                jdbc
                    .sql("update answer set obsolete_at = now() where case_id = ? and question_key = ? and obsolete_at is null")
                    .params(caseId, key)
                    .update() > 0
            if (marked) {
                history.record(HistoryChange(caseId, HistoryKind.ANSWER_OBSOLETED, key, actor, versionOf(caseId), before, null))
            }
        }
    }

    /** The keys of answers kept but marked obsolete (the engine never sees them). */
    fun obsoleteAnswerKeys(caseId: UUID): Set<String> =
        jdbc
            .sql("select question_key from answer where case_id = ? and obsolete_at is not null")
            .param(caseId)
            .query { rs, _ -> rs.getString("question_key") }
            .list()
            .toSet()

    private fun versionOf(caseId: UUID): Int? =
        jdbc
            .sql("select version from tax_case where id = ?")
            .param(caseId)
            .query(Int::class.java)
            .optional()
            .orElse(null)

    /** The column that remembers [marker] was handed out. */
    private fun columnOf(marker: UsageMarker): String =
        when (marker) {
            UsageMarker.FIRST_ANSWER -> "first_answer_event_at"
            UsageMarker.DOCUMENTS_STARTED -> "documents_started_event_at"
        }

    private companion object {
        /** Subject of a status entry in the case history. */
        const val STATUS = "status"
    }
}
