package bg.taxfiller.records

import com.fasterxml.jackson.annotation.JsonInclude
import com.fasterxml.jackson.annotation.JsonValue
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.ResultSet
import java.sql.Timestamp
import java.time.Instant
import java.util.Base64
import java.util.UUID

enum class HistoryKind(
    @get:JsonValue val key: String,
) {
    CREATED("created"),
    EDITED("edited"),
    TRANSITION("transition"),
    DELETED("deleted"),
    RESTORED("restored"),
    COMMENT("comment"),
    SYSTEM("system"),
    ;

    companion object {
        fun of(key: String): HistoryKind = entries.first { it.key == key }
    }
}

/**
 * One change of a record (contract `HistoryLine`). [changes] names the fields that changed, never their values, so
 * personal data is not copied into the history. [actorId] is a member or contact sub, or `system`.
 */
@JsonInclude(JsonInclude.Include.NON_EMPTY)
data class HistoryLine(
    val at: Instant,
    val actorId: String,
    val kind: HistoryKind,
    val from: String? = null,
    val to: String? = null,
    val changes: List<String> = emptyList(),
    val note: String? = null,
)

data class HistoryPage(
    val items: List<HistoryLine>,
    @get:JsonInclude(JsonInclude.Include.ALWAYS) val nextCursor: String?,
)

/** Which record a history line belongs to. */
data class RecordRef(
    val firmId: UUID,
    val type: String,
    val id: UUID,
)

/** The history of firm records, in `record_activity` ([RecordsSchema]). Write a line in the transaction of the change. */
class ActivityLog(
    private val jdbc: JdbcClient,
) {
    fun add(
        record: RecordRef,
        line: HistoryLine,
    ) {
        require(line.note == null || line.note.length <= NOTE_MAX) { "a history note is at most $NOTE_MAX characters" }
        jdbc
            .sql(
                """
                insert into record_activity (id, firm_id, record_type, record_id, at, actor_id, kind, from_status, to_status, changes, note)
                values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """.trimIndent(),
            ).params(
                UUID.randomUUID(),
                record.firmId,
                record.type,
                record.id,
                Timestamp.from(line.at),
                line.actorId,
                line.kind.key,
                line.from,
                line.to,
                line.changes.toTypedArray(),
                line.note,
            ).update()
    }

    /** Newest first, [limit] per page; [cursor] is the `nextCursor` of the previous page. */
    fun page(
        record: RecordRef,
        cursor: String?,
        limit: Int = DEFAULT_LIMIT,
    ): HistoryPage {
        val size = limit.coerceIn(1, MAX_LIMIT)
        val after = cursor?.let(::decode)
        val rows =
            jdbc
                .sql(
                    """
                    select id, at, actor_id, kind, from_status, to_status, changes, note from record_activity
                    where firm_id = ? and record_type = ? and record_id = ?
                      and (cast(? as timestamptz) is null or (at, id) < (cast(? as timestamptz), cast(? as uuid)))
                    order by at desc, id desc limit ?
                    """.trimIndent(),
                ).params(record.firmId, record.type, record.id, after?.first, after?.first, after?.second, size + 1)
                .query { rs: ResultSet, _: Int -> Row(rs.getObject("id", UUID::class.java), line(rs)) }
                .list()
        val next = if (rows.size > size) encode(rows[size - 1]) else null
        return HistoryPage(rows.take(size).map { it.line }, next)
    }

    private data class Row(
        val id: UUID,
        val line: HistoryLine,
    )

    private fun line(rs: ResultSet): HistoryLine =
        HistoryLine(
            at = rs.getTimestamp("at").toInstant(),
            actorId = rs.getString("actor_id"),
            kind = HistoryKind.of(rs.getString("kind")),
            from = rs.getString("from_status"),
            to = rs.getString("to_status"),
            changes = (rs.getArray("changes").array as Array<*>).filterIsInstance<String>(),
            note = rs.getString("note"),
        )

    private fun encode(row: Row): String = Base64.getUrlEncoder().withoutPadding().encodeToString("${row.line.at}|${row.id}".toByteArray())

    private fun decode(cursor: String): Pair<Timestamp, UUID>? =
        runCatching {
            val (at, id) = String(Base64.getUrlDecoder().decode(cursor)).split('|', limit = 2)
            Timestamp.from(Instant.parse(at)) to UUID.fromString(id)
        }.getOrNull()

    companion object {
        const val NOTE_MAX = 500
        const val DEFAULT_LIMIT = 50
        const val MAX_LIMIT = 100
    }
}
