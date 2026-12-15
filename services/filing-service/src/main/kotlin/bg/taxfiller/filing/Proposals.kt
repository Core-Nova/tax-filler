package bg.taxfiller.filing

import bg.taxfiller.filing.event.CaseHistoryRecorder
import bg.taxfiller.filing.model.HistoryChange
import bg.taxfiller.filing.model.HistoryKind
import bg.taxfiller.messaging.Bus
import bg.taxfiller.messaging.ConsumerSettings
import bg.taxfiller.messaging.DurableConsumer
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.JdbcIdempotencyStore
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import io.nats.client.Connection
import org.slf4j.LoggerFactory
import org.springframework.context.SmartLifecycle
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Component
import org.springframework.stereotype.Repository
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Instant
import java.util.UUID
import javax.sql.DataSource

data class Proposal(
    val documentId: UUID,
    val caseId: UUID,
    val docType: String?,
    /** The scanner's fields: key, type, value, confidence, page, bbox. */
    val fields: JsonNode,
    val reason: String?,
    val receivedAt: Instant,
    val status: String,
    /** e.g. `[{"code":"year_mismatch","documentYear":2025,"caseYear":2026}]`; empty when nothing is odd. */
    val warnings: JsonNode,
)

@Repository
class ProposalRepository(
    private val jdbc: JdbcClient,
    private val json: ObjectMapper,
) {
    /** Stores a scan result as pending; a proposal the user already confirmed is never replaced. */
    fun savePending(
        documentId: UUID,
        caseId: UUID,
        docType: String,
        fields: JsonNode,
        templateSetVersion: String?,
        warnings: JsonNode = json.createArrayNode(),
    ) {
        jdbc
            .sql(
                """
                insert into proposal (document_id, case_id, doc_type, fields, template_set_version, warnings, status)
                values (?, ?, ?, ?::jsonb, ?, ?::jsonb, 'pending')
                on conflict (document_id) do update
                   set doc_type = excluded.doc_type, fields = excluded.fields, template_set_version = excluded.template_set_version,
                       warnings = excluded.warnings, status = 'pending', reason = null, received_at = now()
                 where proposal.status <> 'confirmed' and proposal.case_id = excluded.case_id
                """.trimIndent(),
            ).params(documentId, caseId, docType, json.writeValueAsString(fields), templateSetVersion, json.writeValueAsString(warnings))
            .update()
    }

    fun saveFailed(
        documentId: UUID,
        caseId: UUID,
        reason: String,
    ) {
        jdbc
            .sql(
                """
                insert into proposal (document_id, case_id, fields, reason, status) values (?, ?, '[]'::jsonb, ?, 'failed')
                on conflict (document_id) do update set status = 'failed', reason = excluded.reason, received_at = now()
                 where proposal.status <> 'confirmed' and proposal.case_id = excluded.case_id
                """.trimIndent(),
            ).params(documentId, caseId, reason)
            .update()
    }

    fun find(
        caseId: UUID,
        documentId: UUID,
    ): Proposal? =
        jdbc
            .sql(
                "select document_id, case_id, doc_type, fields::text as fields, reason, received_at, status, warnings::text as warnings from proposal where case_id = ? and document_id = ?",
            ).params(caseId, documentId)
            .query { rs, _ ->
                Proposal(
                    documentId = rs.getObject("document_id", UUID::class.java),
                    caseId = rs.getObject("case_id", UUID::class.java),
                    docType = rs.getString("doc_type"),
                    fields = json.readTree(rs.getString("fields")),
                    reason = rs.getString("reason"),
                    receivedAt = rs.getTimestamp("received_at").toInstant(),
                    status = rs.getString("status"),
                    warnings = json.readTree(rs.getString("warnings")),
                )
            }.optional()
            .orElse(null)

    fun forCase(caseId: UUID): List<Proposal> =
        jdbc
            .sql(
                "select document_id, case_id, doc_type, fields::text as fields, reason, received_at, status, warnings::text as warnings from proposal where case_id = ? order by received_at, document_id",
            ).param(caseId)
            .query { rs, _ ->
                Proposal(
                    documentId = rs.getObject("document_id", UUID::class.java),
                    caseId = rs.getObject("case_id", UUID::class.java),
                    docType = rs.getString("doc_type"),
                    fields = json.readTree(rs.getString("fields")),
                    reason = rs.getString("reason"),
                    receivedAt = rs.getTimestamp("received_at").toInstant(),
                    status = rs.getString("status"),
                    warnings = json.readTree(rs.getString("warnings")),
                )
            }.list()

    fun setStatus(
        documentId: UUID,
        status: String,
    ) {
        jdbc.sql("update proposal set status = ? where document_id = ?").params(status, documentId).update()
    }

    /** Removes the proposal of a document of this case; true when there was one. */
    fun delete(
        caseId: UUID,
        documentId: UUID,
    ): Boolean = jdbc.sql("delete from proposal where case_id = ? and document_id = ?").params(caseId, documentId).update() > 0
}

data class Item(
    val documentId: UUID,
    val docType: String,
    val key: String,
    val value: Any?,
    val source: String,
)

data class StoredDocument(
    val documentId: UUID,
    val docType: String,
    val source: String,
    val at: Instant,
)

@Repository
class ItemRepository(
    private val jdbc: JdbcClient,
    private val json: ObjectMapper,
    private val history: CaseHistoryRecorder,
    private val arrivals: bg.taxfiller.filing.event.DocumentArrivals,
) {
    /**
     * Replaces everything stored for this document with [values]; [source] is the document id or `typed`. Writes one
     * `document_confirmed` history entry (PV18) with the values before and after, at the case's current version: call it
     * in the transaction of the version bump. A requested document of this kind is marked received (N12).
     */
    @Transactional
    fun replaceForDocument(
        caseId: UUID,
        documentId: UUID,
        docType: String,
        source: String,
        values: Map<String, Any>,
        confirmedBy: UUID,
    ) {
        val before = valuesOf(caseId, documentId)
        jdbc.sql("delete from item where case_id = ? and document_id = ?").params(caseId, documentId).update()
        values.forEach { (key, value) ->
            jdbc
                .sql(
                    """
                    insert into item (id, case_id, document_id, doc_type, field_key, value, source, confirmed_by)
                    values (?, ?, ?, ?, ?, ?::jsonb, ?, ?)
                    """.trimIndent(),
                ).params(UUID.randomUUID(), caseId, documentId, docType, key, json.writeValueAsString(value), source, confirmedBy)
                .update()
        }
        val version =
            jdbc
                .sql("select version from tax_case where id = ?")
                .param(caseId)
                .query(Int::class.java)
                .single()
        val change = HistoryChange(caseId, HistoryKind.DOCUMENT_CONFIRMED, "$docType:$documentId", confirmedBy, version, before, values)
        history.record(change)
        arrivals.added(caseId, documentId, docType)
    }

    /** What is stored for the document as field key to value, or null when nothing is. */
    fun valuesOf(
        caseId: UUID,
        documentId: UUID,
    ): Map<String, Any?>? =
        forCase(caseId)
            .filter { it.documentId == documentId }
            .associate { it.key to it.value }
            .takeIf { it.isNotEmpty() }

    /** Removes everything stored for a document of this case; true when there was something. */
    fun deleteForDocument(
        caseId: UUID,
        documentId: UUID,
    ): Boolean = jdbc.sql("delete from item where case_id = ? and document_id = ?").params(caseId, documentId).update() > 0

    /** One row per document that has stored values: its type, source and when the values were stored. */
    fun documentsForCase(caseId: UUID): List<StoredDocument> =
        jdbc
            .sql(
                """
                select document_id, min(doc_type) as doc_type, min(source) as source, max(confirmed_at) as at
                  from item where case_id = ? group by document_id order by max(confirmed_at), document_id
                """.trimIndent(),
            ).param(caseId)
            .query { rs, _ ->
                StoredDocument(
                    rs.getObject("document_id", UUID::class.java),
                    rs.getString("doc_type"),
                    rs.getString("source"),
                    rs.getTimestamp("at").toInstant(),
                )
            }.list()

    fun forCase(caseId: UUID): List<Item> =
        jdbc
            .sql(
                "select document_id, doc_type, field_key, value::text as value, source from item where case_id = ? order by confirmed_at, field_key",
            ).param(caseId)
            .query { rs, _ ->
                Item(
                    rs.getObject("document_id", UUID::class.java),
                    rs.getString("doc_type"),
                    rs.getString("field_key"),
                    json.readValue(rs.getString("value"), Any::class.java),
                    rs.getString("source"),
                )
            }.list()
}

/**
 * Turns `document.extracted` and `document.failed` events into proposals. An event is accepted only
 * for a case that exists, whose taxpayer is the event's owner and whose year matches; anything else is
 * dropped with a warning that names no values. Never throws for a bad event (retrying cannot help);
 * a database error does propagate, so the message is delivered again.
 */
@Service
class ProposalIntake(
    private val cases: CaseRepository,
    private val proposals: ProposalRepository,
    private val json: ObjectMapper,
    private val reminders: bg.taxfiller.filing.event.DocumentReminders,
    private val arrivals: bg.taxfiller.filing.event.DocumentArrivals,
) {
    private val log = LoggerFactory.getLogger(ProposalIntake::class.java)

    @Transactional
    fun handle(
        subject: String,
        data: ByteArray,
    ) {
        val body =
            try {
                json.readTree(data)
            } catch (_: Exception) {
                return drop("malformed_json")
            }
        val documentId = uuid(body["documentId"]) ?: return drop("bad_document_id")
        val caseId = uuid(body["caseId"]) ?: return drop("bad_case_id", documentId)
        val owner = uuid(body["ownerId"]) ?: return drop("bad_owner_id", documentId)
        val case = cases.find(caseId) ?: return drop("case_not_found", documentId)
        if (case.taxpayerId != owner) return drop("owner_mismatch", documentId)
        if (body["taxYear"]?.asInt() != case.taxYear) return drop("tax_year_mismatch", documentId)

        when (subject) {
            SUBJECT_EXTRACTED -> {
                val docType = body["docType"]?.takeIf { it.isTextual }?.asText() ?: return drop("no_doc_type", documentId)
                val fields = body["fields"]?.takeIf { it.isArray } ?: return drop("no_fields", documentId)
                proposals.savePending(
                    documentId,
                    caseId,
                    docType,
                    fields,
                    body["templateSetVersion"]?.asText(),
                    warningsFor(fields, case.taxYear),
                )
                reminders.waiting(caseId, case.taxpayerId, documentId)
                arrivals.added(caseId, documentId, docType)
            }
            SUBJECT_FAILED -> proposals.saveFailed(documentId, caseId, body["reason"]?.asText()?.take(64) ?: "failed")
            else -> drop("unknown_subject", documentId)
        }
    }

    /** A scanned year that differs from the case's year is kept as a proposal but flagged. */
    private fun warningsFor(
        fields: JsonNode,
        caseYear: Int,
    ) = json.createArrayNode().also { out ->
        val documentYear =
            fields
                .firstOrNull { it["key"]?.asText() == YEAR_FIELD }
                ?.get("value")
                ?.let { v ->
                    if (v.isIntegralNumber) {
                        v.asInt()
                    } else {
                        v
                            .takeIf { it.isTextual }
                            ?.asText()
                            ?.trim()
                            ?.toIntOrNull()
                    }
                }
        if (documentYear != null && documentYear != caseYear) {
            out
                .addObject()
                .put("code", "year_mismatch")
                .put("documentYear", documentYear)
                .put("caseYear", caseYear)
        }
    }

    private fun uuid(node: JsonNode?): UUID? =
        node?.takeIf { it.isTextual }?.asText()?.let { runCatching { UUID.fromString(it) }.getOrNull() }

    private fun drop(
        reason: String,
        documentId: UUID? = null,
    ) {
        log.warn("dropped document event: reason={} documentId={}", reason, documentId)
    }

    companion object {
        const val SUBJECT_EXTRACTED = "document.extracted"
        const val SUBJECT_FAILED = "document.failed"

        /** Every scanner template that reads a year (sb_45_1, sb_45_5) calls the field this. */
        const val YEAR_FIELD = "tax_year"
    }
}

/**
 * Runs the two durable consumers while the application is up. Connecting happens in the background
 * and is retried, so the service starts and answers requests even when NATS is not there yet.
 */
@Component
class DocumentEventConsumer(
    private val props: FilingProperties,
    private val intake: ProposalIntake,
    private val dataSource: DataSource,
    private val json: ObjectMapper,
) : SmartLifecycle {
    private val log = LoggerFactory.getLogger(DocumentEventConsumer::class.java)

    @Volatile private var running = false
    private var connection: Connection? = null
    private val consumers = mutableListOf<DurableConsumer>()
    private var starter: Thread? = null

    override fun isRunning(): Boolean = running

    @Synchronized
    override fun start() {
        if (running || !props.consumerEnabled) return
        running = true
        starter =
            Thread(::connectAndConsume, "document-consumer-start").also {
                it.isDaemon = true
                it.start()
            }
    }

    private fun connectAndConsume() {
        while (running) {
            try {
                val nc = Bus.connect(props.natsUrl, "filing-service")
                Bus.ensureStream(nc, STREAM, listOf("document.>"))
                val store = JdbcIdempotencyStore(dataSource)
                synchronized(this) {
                    if (!running) {
                        nc.close()
                        return
                    }
                    connection = nc
                    listOf(ProposalIntake.SUBJECT_EXTRACTED, ProposalIntake.SUBJECT_FAILED).forEach { subject ->
                        consumers +=
                            DurableConsumer(
                                nc,
                                ConsumerSettings(STREAM, "${props.consumerPrefix}-" + subject.replace('.', '-'), subject),
                                store,
                                idOf = ::idOf,
                            ) { intake.handle(it.subject, it.data) }.start()
                    }
                }
                log.info("document event consumers started")
                return
            } catch (e: InterruptedException) {
                return
            } catch (e: Exception) {
                log.warn("cannot start document consumers yet: {}", e.javaClass.simpleName)
                try {
                    Thread.sleep(5_000)
                } catch (_: InterruptedException) {
                    return
                }
            }
        }
    }

    /** Subject, document and template set version: a rescan with new templates is a new event. */
    private fun idOf(event: Event): String? =
        runCatching {
            val body = json.readTree(event.data)
            "${event.subject}:${body["documentId"].asText()}:${body["templateSetVersion"]?.asText().orEmpty()}"
        }.getOrNull()

    @Synchronized
    override fun stop() {
        running = false
        starter?.interrupt()
        consumers.forEach { it.close() }
        consumers.clear()
        connection?.close()
        connection = null
    }

    private companion object {
        const val STREAM = "DOCUMENT"
    }
}
