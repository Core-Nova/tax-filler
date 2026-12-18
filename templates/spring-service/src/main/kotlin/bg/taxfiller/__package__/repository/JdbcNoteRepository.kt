package bg.taxfiller.__package__.repository

import bg.taxfiller.__package__.entity.NoteEntity
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.ResultSet
import java.sql.Timestamp
import java.util.UUID

/**
 * [NoteRepository] on PostgreSQL. Each call first binds the transaction to the owner (`app.owner_id`, transaction-local,
 * read by the forced RLS policy of V1) and still filters by `owner_id`: two locks on one door.
 */
class JdbcNoteRepository(
    private val jdbc: JdbcClient,
) : NoteRepository {
    override fun insert(note: NoteEntity) {
        bindOwner(note.ownerId)
        jdbc
            .sql("insert into note (id, owner_id, label, created_at) values (:id, :owner, :label, :createdAt)")
            .param("id", note.id)
            .param("owner", note.ownerId)
            .param("label", note.label)
            .param("createdAt", Timestamp.from(note.createdAt))
            .update()
    }

    override fun listByOwner(
        ownerId: String,
        limit: Int,
    ): List<NoteEntity> {
        bindOwner(ownerId)
        return jdbc
            .sql("select id, owner_id, label, created_at from note where owner_id = :owner order by created_at desc, id limit :limit")
            .param("owner", ownerId)
            .param("limit", limit)
            .query { rs, _ -> row(rs) }
            .list()
    }

    override fun countByOwner(ownerId: String): Long {
        bindOwner(ownerId)
        return jdbc
            .sql("select count(*) from note where owner_id = :owner")
            .param("owner", ownerId)
            .query(Long::class.java)
            .single()
    }

    private fun bindOwner(ownerId: String) {
        jdbc
            .sql("select set_config('$OWNER_SETTING', :owner, true)")
            .param("owner", ownerId)
            .query(String::class.java)
            .single()
    }

    private fun row(rs: ResultSet): NoteEntity =
        NoteEntity(
            rs.getObject("id", UUID::class.java),
            rs.getString("owner_id"),
            rs.getString("label"),
            rs.getTimestamp("created_at").toInstant(),
        )

    private companion object {
        /** The session setting the RLS policy of `note` reads. */
        const val OWNER_SETTING = "app.owner_id"
    }
}
