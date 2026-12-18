package bg.taxfiller.conversation.repository

import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.Timestamp
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

/** One reader of a chat thread: their account id (token `sub`) and their side, `member` or `contact`. */
data class ChatReader(
    val sub: String,
    val kind: String,
)

/**
 * The chat read markers of both sides (AF15, flag `firm.live_chat`), in `thread_member_read` next to the members'
 * markers of AF13. Read and written in the firm's transaction (forced RLS).
 */
interface ChatReadStore {
    /** Everything up to [at] is read by [reader]; a marker only moves forward. */
    fun mark(
        firmId: UUID,
        threadId: UUID,
        reader: ChatReader,
        at: Instant,
    )

    /** Messages of [direction] (`in` for members, `out` for contacts) created after [reader]'s marker. */
    fun unread(
        firmId: UUID,
        threadId: UUID,
        reader: ChatReader,
        direction: String,
    ): Int

    /** The latest marker of anyone on side [kind] of the thread, or null when nobody there has read it. */
    fun latestRead(
        firmId: UUID,
        threadId: UUID,
        kind: String,
    ): Instant?
}

class JdbcChatReads(
    private val jdbc: JdbcClient,
) : ChatReadStore {
    override fun mark(
        firmId: UUID,
        threadId: UUID,
        reader: ChatReader,
        at: Instant,
    ) {
        jdbc
            .sql(
                "insert into thread_member_read (firm_id, thread_id, member_sub, read_at, reader_kind) values (?, ?, ?, ?, ?) " +
                    "on conflict (firm_id, thread_id, member_sub) do update set read_at = greatest(thread_member_read.read_at, " +
                    "excluded.read_at), reader_kind = excluded.reader_kind",
            ).params(firmId, threadId, reader.sub, OffsetDateTime.ofInstant(at, ZoneOffset.UTC), reader.kind)
            .update()
    }

    override fun unread(
        firmId: UUID,
        threadId: UUID,
        reader: ChatReader,
        direction: String,
    ): Int =
        jdbc
            .sql(
                "select count(*) from message m where m.firm_id = :firm and m.data ->> 'threadId' = :thread " +
                    "and m.data ->> 'direction' = :direction and not exists (select 1 from thread_member_read r " +
                    "where r.firm_id = m.firm_id and r.thread_id = :threadId and r.member_sub = :sub and r.read_at >= m.created_at)",
            ).param("firm", firmId)
            .param("thread", threadId.toString())
            .param("threadId", threadId)
            .param("direction", direction)
            .param("sub", reader.sub)
            .query(Int::class.java)
            .single()

    override fun latestRead(
        firmId: UUID,
        threadId: UUID,
        kind: String,
    ): Instant? =
        jdbc
            .sql("select max(read_at) from thread_member_read where firm_id = ? and thread_id = ? and reader_kind = ?")
            .params(firmId, threadId, kind)
            .query { rs, _ -> rs.getTimestamp(1)?.let(Timestamp::toInstant) }
            .list()
            .firstOrNull()
}
