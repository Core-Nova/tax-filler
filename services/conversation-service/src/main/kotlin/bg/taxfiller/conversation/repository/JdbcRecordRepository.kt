package bg.taxfiller.conversation.repository

import bg.taxfiller.conversation.entity.RecordRow
import bg.taxfiller.conversation.model.RecordTables
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.ResultSet
import java.sql.Timestamp
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

/**
 * The record tables over JDBC. Table names come from [RecordTables] only; sort columns from [SORTS] only. `label` is
 * each table's search text (a mailbox's address; a triage item's sender index; a thread's or a mail's subject index, never
 * a subject; a template's name).
 */
class JdbcRecordRepository(
    private val jdbc: JdbcClient,
) : RecordReader,
    RecordWriter {
    override fun find(
        table: String,
        firmId: UUID,
        id: UUID,
    ): RecordRow? = one(table, firmId, id, "")

    override fun findForUpdate(
        table: String,
        firmId: UUID,
        id: UUID,
    ): RecordRow? = one(table, firmId, id, " for update")

    private fun one(
        table: String,
        firmId: UUID,
        id: UUID,
        suffix: String,
    ): RecordRow? =
        jdbc
            .sql("select $COLUMNS from ${checked(table)} t where t.firm_id = ? and t.id = ?$suffix")
            .params(firmId, id)
            .query(::row)
            .optional()
            .orElse(null)

    override fun page(
        table: String,
        firmId: UUID,
        filter: ListFilter,
    ): List<RecordRow> {
        val sql =
            "select $COLUMNS from ${checked(table)} t where ${where(withStatus = true)} " +
                "order by ${orderBy(table, filter.query.sort)} limit :limit offset :offset"
        return jdbc
            .sql(sql)
            .params(params(firmId, filter) + mapOf("limit" to filter.query.limit + 1, "offset" to filter.offset))
            .query(::row)
            .list()
    }

    override fun counts(
        table: String,
        firmId: UUID,
        filter: ListFilter,
    ): Map<String, Int> =
        jdbc
            .sql("select t.status, count(*) as n from ${checked(table)} t where ${where(withStatus = false)} group by t.status")
            .params(params(firmId, filter))
            .query { rs, _ -> rs.getString("status") to rs.getInt("n") }
            .list()
            .toMap()

    override fun withField(
        table: String,
        firmId: UUID,
        field: String,
        value: String,
    ): List<RecordRow> {
        require(field in FIELDS) { "not a searchable field: $field" }
        return jdbc
            .sql("select $COLUMNS from ${checked(table)} t where t.firm_id = ? and t.data ->> '$field' = ? order by t.created_at, t.id")
            .params(firmId, value)
            .query(::row)
            .list()
    }

    override fun insert(
        table: String,
        row: RecordRow,
    ) {
        jdbc
            .sql(
                "insert into ${checked(table)} (id, firm_id, client_id, version, status, data, created_at, updated_at) " +
                    "values (?, ?, ?, ?, ?, cast(? as jsonb), ?, ?)",
            ).params(
                row.id,
                row.firmId,
                row.clientId,
                row.version,
                row.status,
                row.data,
                Timestamp.from(row.createdAt),
                Timestamp.from(row.updatedAt),
            ).update()
    }

    override fun update(
        table: String,
        row: RecordRow,
    ) {
        jdbc
            .sql(
                "update ${checked(table)} set client_id = ?, version = ?, status = ?, data = cast(? as jsonb), updated_at = ? " +
                    "where firm_id = ? and id = ?",
            ).params(row.clientId, row.version, row.status, row.data, Timestamp.from(row.updatedAt), row.firmId, row.id)
            .update()
    }

    override fun delete(
        table: String,
        firmId: UUID,
        id: UUID,
    ) {
        jdbc.sql("delete from ${checked(table)} where firm_id = ? and id = ?").params(firmId, id).update()
    }

    private fun params(
        firmId: UUID,
        filter: ListFilter,
    ): Map<String, Any?> {
        val q = filter.query
        val f = q.filters
        return mapOf(
            "firm" to firmId,
            "status" to q.status,
            "client" to f.client,
            "entity" to f.entity?.toString(),
            "assignee" to f.assignee,
            "mailbox" to f.mailbox?.toString(),
            "kind" to f.kind,
            "channel" to f.channel,
            "thread" to f.thread?.toString(),
            "category" to f.category,
            "coveredFor" to f.coveredFor,
            "overdueBefore" to f.overdueBefore?.let { OffsetDateTime.ofInstant(it, ZoneOffset.UTC) },
            "waiting" to f.waiting,
            "threadOverdueBefore" to f.threadOverdueBefore?.let { OffsetDateTime.ofInstant(it, ZoneOffset.UTC) },
            "unreadFor" to f.unreadFor,
            "anyIndex" to (q.indexes != null),
            "indexes" to (q.indexes?.ifEmpty { null } ?: listOf("")),
            "q" to q.q?.let { "%" + it.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%" },
            "viewer" to filter.viewerSub,
            "seeRestricted" to filter.seeRestricted,
        )
    }

    private fun where(withStatus: Boolean): String {
        val status = if (withStatus) "and (cast(:status as text) is null or t.status = cast(:status as text)) " else ""
        return "t.firm_id = :firm $status" +
            "and (cast(:client as uuid) is null or t.client_id = cast(:client as uuid)) " +
            "and (cast(:entity as text) is null or t.data ->> 'entityId' = cast(:entity as text) " +
            "or t.data -> 'entityIds' @> jsonb_build_array(cast(:entity as text))) " +
            "and (cast(:mailbox as text) is null or t.data ->> 'mailboxId' = cast(:mailbox as text)) " +
            "and (cast(:kind as text) is null or t.data ->> 'kind' = cast(:kind as text)) " +
            "and (cast(:channel as text) is null or t.data ->> 'channel' = cast(:channel as text)) " +
            "and (cast(:thread as text) is null or t.data ->> 'threadId' = cast(:thread as text)) " +
            "and (cast(:category as text) is null or t.data ->> 'category' = cast(:category as text)) " +
            "and (cast(:coveredFor as text) is null or t.data ->> 'coveredFor' = cast(:coveredFor as text)) " +
            "and (cast(:overdueBefore as timestamptz) is null or ($OVERDUE)) " +
            "and (cast(:waiting as text) is null or ($WAITING)) " +
            "and (cast(:threadOverdueBefore as timestamptz) is null or ($THREAD_OVERDUE)) " +
            "and (cast(:unreadFor as text) is null or ($UNREAD)) " +
            "and (cast(:q as text) is null or t.label ilike cast(:q as text)) " +
            "and (not cast(:anyIndex as boolean) or t.label in (:indexes)) " +
            "and (cast(:assignee as text) is null or $ASSIGNEE_MATCH) " +
            "and (cast(:seeRestricted as boolean) or not $HIDDEN_CLIENT)"
    }

    private fun orderBy(
        table: String,
        sort: String?,
    ): String {
        val key = sort?.removePrefix("-") ?: return DEFAULT_ORDER[table] ?: "t.created_at desc, t.id desc"
        val column = SORTS[key] ?: error("unchecked sort '$key'")
        val direction = if (sort.startsWith("-")) "desc" else "asc"
        return "$column $direction nulls last, t.id $direction"
    }

    private fun checked(table: String): String {
        require(table in RecordTables.ALL) { "not a record table: $table" }
        return table
    }

    private fun row(
        rs: ResultSet,
        @Suppress("UNUSED_PARAMETER") n: Int,
    ): RecordRow =
        RecordRow(
            id = rs.getObject("id", UUID::class.java),
            firmId = rs.getObject("firm_id", UUID::class.java),
            clientId = rs.getObject("client_id", UUID::class.java),
            version = rs.getInt("version"),
            status = rs.getString("status"),
            data = rs.getString("data"),
            createdAt = rs.getTimestamp("created_at").toInstant(),
            updatedAt = rs.getTimestamp("updated_at").toInstant(),
        )

    companion object {
        /** `data` fields [withField] may match: a mailbox's address, a message's thread, a thread's channel. */
        val FIELDS = setOf("address", "threadId", "channel")

        /**
         * Triage: oldest unassigned first (contract `listTriageItems`); threads: latest message first; messages: oldest
         * first (`listMessages`); the other lists newest first.
         */
        private val DEFAULT_ORDER =
            mapOf(
                RecordTables.TRIAGE_ITEM to "(t.status = 'new') desc, t.created_at asc, t.id asc",
                RecordTables.THREAD to "(t.data ->> 'lastMessageAt') desc nulls last, t.id desc",
                RecordTables.MESSAGE to "t.created_at asc, t.id asc",
                RecordTables.TEMPLATE to "t.label asc, t.id asc",
            )

        /** `sort` keys the lists accept and their columns (`due`: ISO dates sort as text). */
        val SORTS =
            mapOf(
                "name" to "t.label",
                "createdAt" to "t.created_at",
                "updatedAt" to "t.updated_at",
                "status" to "t.status",
                "receivedAt" to "(t.data ->> 'receivedAt')",
                "lastMessageAt" to "(t.data ->> 'lastMessageAt')",
            )

        private const val COLUMNS = "t.id, t.firm_id, t.client_id, t.version, t.status, t.data::text as data, t.created_at, t.updated_at"

        /** A triage item's assignee, a mailbox's owner, a mail's author. */
        private const val ASSIGNEE_MATCH =
            "(t.data ->> 'assigneeId' = cast(:assignee as text) or t.data ->> 'ownerId' = cast(:assignee as text) " +
                "or t.data ->> 'authorId' = cast(:assignee as text))"

        /** AF37: an open item nobody has answered, made before the firm's first-reply time (waiting and snoozed ones do not run the clock). */
        private const val OVERDUE =
            "t.status in ('new','assigned') and t.data ->> 'firstReplyAt' is null " +
                "and t.created_at < cast(:overdueBefore as timestamptz)"

        /** AF13: an open thread whose latest message came from outside (`us`) or from the firm (`client`). */
        private const val WAITING =
            "t.status = 'open' and t.data ->> 'lastDirection' = case cast(:waiting as text) when 'us' then 'in' else 'out' end"

        /** AF13: an open thread the client has waited on, unanswered, since before the cut-off. */
        private const val THREAD_OVERDUE =
            "t.status = 'open' and t.data ->> 'lastDirection' = 'in' and t.data ->> 'waitingSince' is not null " +
                "and cast(t.data ->> 'waitingSince' as timestamptz) < cast(:threadOverdueBefore as timestamptz)"

        /** AF13: an incoming message after the member's read marker. */
        private const val UNREAD =
            "exists (select 1 from message m where m.firm_id = t.firm_id and m.data ->> 'threadId' = cast(t.id as text) " +
                "and m.data ->> 'direction' = 'in' and not exists (select 1 from thread_member_read r where r.firm_id = t.firm_id " +
                "and r.thread_id = t.id and r.member_sub = cast(:unreadFor as text) and r.read_at >= m.created_at))"

        private const val HIDDEN_CLIENT =
            "exists (select 1 from client_access ca where ca.firm_id = t.firm_id and ca.client_id = t.client_id " +
                "and ca.restricted and not (cast(:viewer as text) = any(ca.members)))"
    }
}
