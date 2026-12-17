package bg.taxfiller.filing

import bg.taxfiller.filing.crypto.EncryptedValue
import bg.taxfiller.filing.crypto.FieldCipher
import bg.taxfiller.filing.event.CaseEventRecorder
import bg.taxfiller.filing.event.CaseHistoryRecorder
import bg.taxfiller.filing.model.CaseStatus
import bg.taxfiller.filing.model.CaseTransitions
import bg.taxfiller.filing.model.EngineCaseInput
import bg.taxfiller.filing.model.EngineJurisdiction
import bg.taxfiller.filing.model.HistoryChange
import bg.taxfiller.filing.model.HistoryKind
import bg.taxfiller.filing.model.NewCase
import bg.taxfiller.filing.model.SavedOutcome
import bg.taxfiller.web.ConflictException
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.boot.autoconfigure.SpringBootApplication
import org.springframework.boot.context.properties.ConfigurationProperties
import org.springframework.boot.context.properties.EnableConfigurationProperties
import org.springframework.boot.runApplication
import org.springframework.http.HttpHeaders
import org.springframework.http.MediaType
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Component
import org.springframework.stereotype.Repository
import org.springframework.transaction.annotation.Propagation
import org.springframework.transaction.annotation.Transactional
import org.springframework.web.client.RestClient
import java.time.Instant
import java.util.UUID

@ConfigurationProperties("taxfiller.filing")
data class FilingProperties(
    val engineUrl: String,
    /**
     * ISO 3166-1 alpha-2 country of the deadline reminders, which work per tax year rather than per case. Cases carry
     * their own country (CY09); new ones take it from the request or the registry's default, never from here.
     */
    val country: String = "BG",
    val natsUrl: String = "nats://localhost:4222",
    /** Off in tests that do not need the document event consumer. */
    val consumerEnabled: Boolean = true,
    /** Prefix of the durable consumer names; tests use their own so they never compete with a running service. */
    val consumerPrefix: String = "filing",
)

@SpringBootApplication
@EnableConfigurationProperties(FilingProperties::class)
class FilingApplication

fun main(args: Array<String>) {
    runApplication<FilingApplication>(*args)
}

data class TaxCase(
    val id: UUID,
    val taxpayerId: UUID,
    val taxYear: Int,
    /** ISO 3166-1 alpha-2 country of the return (CY09; every case before it is BG). */
    val country: String,
    /** ISO 4217 code of the case's money: the pack's currency when the case was opened (CY06). */
    val currency: String,
    val status: String,
    /** The pack version the engine last answered the case with (QX04): information, moved by every interview step. */
    val rulePackVersion: String?,
    val version: Int,
    val createdAt: Instant,
    val updatedAt: Instant,
    /** Where the interview ended in a stop screen; null while questions are open. */
    val outcome: SavedOutcome? = null,
    /** Why the client sent the return back (PV11); cleared by the next status change. */
    val statusNote: String? = null,
    /** Who sent the return to the client and when (N07); cleared with [approval] when the case drops to `in_progress`. */
    val prepared: ApprovalMark? = null,
    /** Who approved the return (the client's `sub`) and when (N07); voided by any change. */
    val approval: ApprovalMark? = null,
    /** `original`, or `corrective` for a correction of a filed return (PV20). */
    val kind: String = KIND_ORIGINAL,
    /** The filed case this correction corrects and that case's frozen version (PV20); null for an original. */
    val originalCaseId: UUID? = null,
    val originalVersion: Int? = null,
    /** Who marked the return filed (the taxpayer in person) and when (PV20); null until then. */
    val filed: ApprovalMark? = null,
    /**
     * The pack version the case is pinned to (CY09): the registry's version when the case was opened, sent to the engine
     * on compute. Null only for a case from before CY09 without a stored version, until its next interview step pins it.
     */
    val packVersion: String? = null,
    /** The accountant workspace the case belongs to (AC03); null for a personal case. Set when a custodian opens it (AC06). */
    val workspaceId: UUID? = null,
) {
    val isCorrective: Boolean get() = kind == KIND_CORRECTIVE

    /** Where tax-engine computes this case: `/v1/{country}/{year}/...` (CY05). */
    val jurisdiction: EngineJurisdiction get() = EngineJurisdiction(country, taxYear)

    companion object {
        const val KIND_ORIGINAL = "original"
        const val KIND_CORRECTIVE = "corrective"
    }
}

/** One step of client approval (N07): the actor's id (`act.sub`, else `sub`) and the time. Never a name. */
data class ApprovalMark(
    val by: UUID,
    val at: Instant,
)

/** The once-per-case usage events and the column that remembers each was handed out. */
enum class UsageMarker(
    val column: String,
) {
    FIRST_ANSWER("first_answer_event_at"),
    DOCUMENTS_STARTED("documents_started_event_at"),
}

@Repository
class CaseRepository(
    private val jdbc: JdbcClient,
    private val json: ObjectMapper,
    private val events: CaseEventRecorder,
    private val cipher: FieldCipher,
    private val history: CaseHistoryRecorder,
) {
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
            .query(::map)
            .optional()
            .orElse(null)

    /** True for exactly one caller per case and marker: the one that may publish the "first ..." usage event. */
    fun claimFirst(
        caseId: UUID,
        marker: UsageMarker,
    ): Boolean =
        jdbc
            .sql("update tax_case set ${marker.column} = now() where id = ? and ${marker.column} is null")
            .param(caseId)
            .update() == 1

    fun find(id: UUID): TaxCase? =
        jdbc
            .sql("select * from tax_case where id = ?")
            .param(id)
            .query(::map)
            .optional()
            .orElse(null)

    fun listFor(taxpayerId: UUID): List<TaxCase> =
        jdbc
            .sql("select * from tax_case where taxpayer_id = ? order by tax_year desc, country, created_at desc, id")
            .param(taxpayerId)
            .query(::map)
            .list()

    fun answers(caseId: UUID): Map<String, Any?> =
        jdbc
            .sql("select question_key, value::text as value from answer where case_id = ? and obsolete_at is null")
            .param(caseId)
            .query { rs, _ -> rs.getString("question_key") to json.readValue(rs.getString("value"), Any::class.java) }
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
        rulePackVersion: String?,
    ): Int? {
        val bumped = bumpAndDrop(caseId, expectedVersion, rulePackVersion, answeredBy) ?: return null
        writeAnswer(caseId, key, value, answeredBy, bumped)
        return bumped
    }

    /**
     * Stores one answer (clearing an obsolete mark) and writes its `answer_set` history entry at [version], without
     * moving the version: the caller has already bumped it in the same transaction ([saveAnswer]; a restore, PV19).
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
        jdbc
            .sql(
                """
                insert into answer (case_id, question_key, value, answered_by) values (?, ?, ?::jsonb, ?)
                on conflict (case_id, question_key)
                do update set value = excluded.value, answered_by = excluded.answered_by, answered_at = now(),
                              obsolete_at = null
                """.trimIndent(),
            ).params(caseId, key, json.writeValueAsString(value), answeredBy)
            .update()
        history.record(HistoryChange(caseId, HistoryKind.ANSWER_SET, key, answeredBy, version, before, value))
    }

    private fun storedAnswer(
        caseId: UUID,
        key: String,
    ): Any? =
        jdbc
            .sql("select value::text from answer where case_id = ? and question_key = ?")
            .params(caseId, key)
            .query(String::class.java)
            .optional()
            .map { json.readValue(it, Any::class.java) }
            .orElse(null)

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
            .query(::map)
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
        val sealed = note?.let { cipher.encrypt(it, caseId, STATUS_NOTE) }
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

    private fun map(
        rs: java.sql.ResultSet,
        @Suppress("UNUSED_PARAMETER") row: Int,
    ) = TaxCase(
        id = rs.getObject("id", UUID::class.java),
        taxpayerId = rs.getObject("taxpayer_id", UUID::class.java),
        taxYear = rs.getInt("tax_year"),
        country = rs.getString("country"),
        currency = rs.getString("currency"),
        status = rs.getString("status"),
        rulePackVersion = rs.getString("rule_pack_version"),
        version = rs.getInt("version"),
        createdAt = rs.getTimestamp("created_at").toInstant(),
        updatedAt = rs.getTimestamp("updated_at").toInstant(),
        outcome =
            rs.getString("outcome_key")?.let {
                SavedOutcome(it, rs.getString("outcome_reason"), rs.getString("outcome_question"), rs.getString("outcome_pack_version"))
            },
        statusNote = openNote(rs),
        prepared = markOf(rs, "prepared"),
        approval = markOf(rs, "approved"),
        kind = rs.getString("kind"),
        originalCaseId = rs.getObject("original_case_id", UUID::class.java),
        originalVersion = rs.getObject("original_version") as Int?,
        filed = markOf(rs, "filed"),
        packVersion = rs.getString("pack_version"),
        workspaceId = rs.getObject("workspace_id", UUID::class.java),
    )

    private fun markOf(
        rs: java.sql.ResultSet,
        prefix: String,
    ): ApprovalMark? {
        val by = rs.getObject("${prefix}_by", UUID::class.java) ?: return null
        val at = rs.getTimestamp("${prefix}_at") ?: return null
        return ApprovalMark(by, at.toInstant())
    }

    private fun openNote(rs: java.sql.ResultSet): String? {
        val payload = rs.getString("status_note_enc") ?: return null
        val value = EncryptedValue(rs.getString("status_note_kid"), payload)
        return cipher.decrypt(value, rs.getObject("id", UUID::class.java), STATUS_NOTE)
    }

    private companion object {
        /** Part of the associated data of the sealed note: renaming it makes stored notes unreadable. */
        const val STATUS_NOTE = "status_note_enc"

        /** Subject of a status entry in the case history. */
        const val STATUS = "status"
    }
}

/** What filing-service needs from tax-engine. An interface so tests can stand in for it. */
interface EngineClient {
    /** The next step for these answers, as the engine's JSON. */
    fun next(
        jurisdiction: EngineJurisdiction,
        answers: Map<String, Any?>,
        bearerToken: String,
        at: String? = null,
        view: String? = null,
    ): JsonNode

    /** Null when the answer is valid, otherwise a stable error code. */
    fun validate(
        jurisdiction: EngineJurisdiction,
        key: String,
        value: Any?,
        bearerToken: String,
    ): String?

    /** The engine's required-documents JSON for these answers. */
    fun requiredDocuments(
        jurisdiction: EngineJurisdiction,
        answers: Map<String, Any?>,
        bearerToken: String,
    ): JsonNode

    /** Labels and types of a document type's fields; null when the engine does not know the type. */
    fun documentFields(
        jurisdiction: EngineJurisdiction,
        docType: String,
        bearerToken: String,
    ): JsonNode?

    /** The engine's `Computation` for this input; throws [EngineUnavailableException] when it cannot answer. */
    fun compute(
        jurisdiction: EngineJurisdiction,
        input: EngineCaseInput,
        bearerToken: String,
    ): JsonNode

    /** The engine's `{ currency, missing }` for this input; throws [EngineUnavailableException] when it cannot answer. */
    fun missing(
        jurisdiction: EngineJurisdiction,
        input: EngineCaseInput,
        bearerToken: String,
    ): JsonNode
}

/** tax-engine could not be reached or failed. Carries no request data. */
class EngineUnavailableException(
    cause: Throwable? = null,
) : RuntimeException("tax-engine is unavailable", cause)

@Component
class HttpEngineClient(
    props: FilingProperties,
) : EngineClient {
    private val http = RestClient.builder().baseUrl(props.engineUrl).build()

    override fun next(
        jurisdiction: EngineJurisdiction,
        answers: Map<String, Any?>,
        bearerToken: String,
        at: String?,
        view: String?,
    ): JsonNode =
        http
            .post()
            .uri("/v1/{country}/{year}/interview/next", jurisdiction.country, jurisdiction.taxYear)
            .header(HttpHeaders.AUTHORIZATION, "Bearer $bearerToken")
            .contentType(MediaType.APPLICATION_JSON)
            .body(mapOf<String, Any?>("answers" to answers) + listOfNotNull(at?.let { "at" to it }, view?.let { "view" to it }))
            .retrieve()
            .body(JsonNode::class.java)!!

    override fun validate(
        jurisdiction: EngineJurisdiction,
        key: String,
        value: Any?,
        bearerToken: String,
    ): String? {
        val res =
            http
                .post()
                .uri("/v1/{country}/{year}/interview/validate", jurisdiction.country, jurisdiction.taxYear)
                .header(HttpHeaders.AUTHORIZATION, "Bearer $bearerToken")
                .contentType(MediaType.APPLICATION_JSON)
                .body(mapOf("key" to key, "value" to value))
                .retrieve()
                .body(JsonNode::class.java)!!
        return if (res["valid"].asBoolean()) null else res["code"]?.asText() ?: "invalid"
    }

    override fun requiredDocuments(
        jurisdiction: EngineJurisdiction,
        answers: Map<String, Any?>,
        bearerToken: String,
    ): JsonNode =
        http
            .post()
            .uri("/v1/{country}/{year}/documents/required", jurisdiction.country, jurisdiction.taxYear)
            .header(HttpHeaders.AUTHORIZATION, "Bearer $bearerToken")
            .contentType(MediaType.APPLICATION_JSON)
            .body(mapOf("answers" to answers))
            .retrieve()
            .body(JsonNode::class.java)!!

    override fun documentFields(
        jurisdiction: EngineJurisdiction,
        docType: String,
        bearerToken: String,
    ): JsonNode? =
        try {
            http
                .get()
                .uri("/v1/{country}/{year}/documents/fields/{docType}", jurisdiction.country, jurisdiction.taxYear, docType)
                .header(HttpHeaders.AUTHORIZATION, "Bearer $bearerToken")
                .retrieve()
                .body(JsonNode::class.java)
        } catch (_: org.springframework.web.client.HttpClientErrorException.NotFound) {
            null
        }

    override fun compute(
        jurisdiction: EngineJurisdiction,
        input: EngineCaseInput,
        bearerToken: String,
    ): JsonNode = post("/v1/{country}/{year}/compute", jurisdiction, input, bearerToken)

    override fun missing(
        jurisdiction: EngineJurisdiction,
        input: EngineCaseInput,
        bearerToken: String,
    ): JsonNode = post("/v1/{country}/{year}/missing", jurisdiction, input, bearerToken)

    private fun post(
        uri: String,
        jurisdiction: EngineJurisdiction,
        input: EngineCaseInput,
        bearerToken: String,
    ): JsonNode =
        try {
            http
                .post()
                .uri(uri, jurisdiction.country, jurisdiction.taxYear)
                .header(HttpHeaders.AUTHORIZATION, "Bearer $bearerToken")
                .contentType(MediaType.APPLICATION_JSON)
                .body(input)
                .retrieve()
                .body(JsonNode::class.java)!!
        } catch (e: org.springframework.web.client.RestClientException) {
            throw EngineUnavailableException(e)
        }
}
