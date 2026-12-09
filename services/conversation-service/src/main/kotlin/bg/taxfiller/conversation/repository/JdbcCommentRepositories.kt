package bg.taxfiller.conversation.repository

import bg.taxfiller.conversation.entity.CommentRow
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.ResultSet
import java.sql.Timestamp
import java.util.UUID

/** `comment` over JDBC. Every query filters by firm as well; row-level security is the second line. */
class JdbcCommentStore(
    private val jdbc: JdbcClient,
) : CommentStore {
    override fun find(
        firmId: UUID,
        id: UUID,
    ): CommentRow? = one(firmId, id, "")

    override fun findForUpdate(
        firmId: UUID,
        id: UUID,
    ): CommentRow? = one(firmId, id, " for update")

    private fun one(
        firmId: UUID,
        id: UUID,
        suffix: String,
    ): CommentRow? =
        jdbc
            .sql("select $COLUMNS from comment where firm_id = ? and id = ?$suffix")
            .params(firmId, id)
            .query(::row)
            .optional()
            .orElse(null)

    override fun page(
        firmId: UUID,
        record: String,
        offset: Int,
        limit: Int,
    ): List<CommentRow> =
        jdbc
            .sql("select $COLUMNS from comment where firm_id = ? and record_ref = ? order by created_at, id limit ? offset ?")
            .params(firmId, record, limit, offset)
            .query(::row)
            .list()

    override fun insert(row: CommentRow) {
        jdbc
            .sql(
                "insert into comment ($COLUMNS) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            ).params(
                row.id,
                row.firmId,
                row.record,
                row.clientId,
                row.authorId,
                row.mentions.toTypedArray(),
                row.version,
                Timestamp.from(row.createdAt),
                row.editedAt?.let(Timestamp::from),
                row.deletedAt?.let(Timestamp::from),
            ).update()
    }

    override fun update(row: CommentRow) {
        jdbc
            .sql("update comment set mentions = ?, version = ?, edited_at = ?, deleted_at = ? where firm_id = ? and id = ?")
            .params(
                row.mentions.toTypedArray(),
                row.version,
                row.editedAt?.let(Timestamp::from),
                row.deletedAt?.let(Timestamp::from),
                row.firmId,
                row.id,
            ).update()
    }

    private fun row(
        rs: ResultSet,
        @Suppress("UNUSED_PARAMETER") n: Int,
    ): CommentRow =
        CommentRow(
            id = rs.getObject("id", UUID::class.java),
            firmId = rs.getObject("firm_id", UUID::class.java),
            record = rs.getString("record_ref"),
            clientId = rs.getObject("client_id", UUID::class.java),
            authorId = rs.getString("author_id"),
            mentions = (rs.getArray("mentions").array as Array<*>).filterIsInstance<String>(),
            version = rs.getInt("version"),
            createdAt = rs.getTimestamp("created_at").toInstant(),
            editedAt = rs.getTimestamp("edited_at")?.toInstant(),
            deletedAt = rs.getTimestamp("deleted_at")?.toInstant(),
        )

    private companion object {
        const val COLUMNS = "id, firm_id, record_ref, client_id, author_id, mentions, version, created_at, edited_at, deleted_at"
    }
}

/** [MemberDirectory] over the access projection's `member_status` and `client_access` (read in the caller's firm). */
class JdbcMemberDirectory(
    private val jdbc: JdbcClient,
) : MemberDirectory {
    override fun active(
        firmId: UUID,
        subs: Collection<String>,
    ): Set<String> {
        if (subs.isEmpty()) return emptySet()
        return jdbc
            .sql("select member_sub from member_status where firm_id = :firm and active and member_sub in (:subs)")
            .param("firm", firmId)
            .param("subs", subs.toList())
            .query(String::class.java)
            .list()
            .toSet()
    }

    override fun restrictedTo(
        firmId: UUID,
        clientId: UUID,
    ): Set<String>? =
        jdbc
            .sql("select members from client_access where firm_id = ? and client_id = ? and restricted")
            .params(firmId, clientId)
            .query { rs, _ -> (rs.getArray(1).array as Array<*>).filterIsInstance<String>().toSet() }
            .optional()
            .orElse(null)
}
