package bg.taxfiller.accounting.repository

import bg.taxfiller.accounting.model.ListQuery
import bg.taxfiller.accounting.model.Viewer
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.ResultSet
import java.sql.Timestamp
import java.time.Instant
import java.util.Base64
import java.util.UUID

/** Leaves out the records of restricted clients the viewer is not assigned to (table alias `t`). */
private const val HIDDEN_CLIENT =
    "not exists (select 1 from client_access ca where ca.firm_id = t.firm_id and ca.client_id = t.client_id " +
        "and ca.restricted and not (:viewer = any(ca.members)))"

/** The `where` of a list: always the firm and the viewer's restriction, then the filters that were given. */
class Filter(
    viewer: Viewer,
) {
    private val clauses = mutableListOf("t.firm_id = :firm")
    private val values = mutableMapOf<String, Any>("firm" to viewer.firmId)

    init {
        if (!viewer.seeRestricted) add(HIDDEN_CLIENT, "viewer", viewer.sub)
    }

    fun add(
        clause: String,
        name: String,
        value: Any?,
    ): Filter {
        if (value != null) {
            clauses += clause
            values[name] = value
        }
        return this
    }

    fun add(clause: String): Filter {
        clauses += clause
        return this
    }

    val where: String get() = clauses.joinToString(" and ")
    val params: Map<String, Any> get() = values
}

/** The filters every record list has. */
internal fun Filter.common(query: ListQuery): Filter =
    add("t.client_id = :client", "client", query.client).add("t.entity_id = :entity", "entity", query.entity)

/** How many records of [table] each status has under [filter]. */
internal fun JdbcClient.countByStatus(
    table: String,
    filter: Filter,
): Map<String, Int> =
    sql("select t.status, count(*) as n from $table t where ${filter.where} group by t.status")
        .params(filter.params)
        .query { rs, _ -> rs.getString("status") to rs.getInt("n") }
        .list()
        .toMap()

internal fun ResultSet.uuid(column: String): UUID = getObject(column, UUID::class.java)

internal fun ResultSet.uuidOrNull(column: String): UUID? = getObject(column, UUID::class.java)

internal fun ResultSet.instant(column: String): Instant = getTimestamp(column).toInstant()

internal fun ResultSet.intOrNull(column: String): Int? = getInt(column).takeUnless { wasNull() }

internal fun ResultSet.texts(column: String): List<String> = (getArray(column).array as Array<*>).filterIsInstance<String>()

internal fun Instant.sql(): Timestamp = Timestamp.from(this)

/** The page position on the wire: opaque to the caller; one that was not made here reads as the first page. */
object Cursors {
    fun encode(text: String): String = Base64.getUrlEncoder().withoutPadding().encodeToString(text.toByteArray())

    fun decode(cursor: String?): String? = cursor?.let { runCatching { String(Base64.getUrlDecoder().decode(it)) }.getOrNull() }

    fun offset(cursor: String?): Int = decode(cursor)?.removePrefix("o:")?.toIntOrNull()?.coerceAtLeast(0) ?: 0

    fun ofOffset(offset: Int): String = encode("o:$offset")
}

/** One page of rows and where the next begins. */
data class Slice<T>(
    val rows: List<T>,
    val nextCursor: String?,
) {
    companion object {
        /** [rows] was read with one row more than [limit]: that row only says that there is another page. */
        fun <T> byOffset(
            rows: List<T>,
            limit: Int,
            offset: Int,
        ): Slice<T> = Slice(rows.take(limit), if (rows.size > limit) Cursors.ofOffset(offset + limit) else null)
    }
}
