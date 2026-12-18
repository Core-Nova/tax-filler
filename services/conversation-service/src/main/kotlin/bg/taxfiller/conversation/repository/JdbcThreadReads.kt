package bg.taxfiller.conversation.repository

import org.springframework.jdbc.core.simple.JdbcClient
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

/** What each member has read of a thread (AF13, flag `firm.thread_states`). Read and written in the firm's transaction. */
interface ThreadReadStore {
    /** Everything up to [at] is read by [member] (a later marker replaces an earlier one). */
    fun markRead(
        firmId: UUID,
        threadId: UUID,
        member: String,
        at: Instant,
    )

    /** Forgets the marker: every incoming message of the thread is unread for [member] again. */
    fun markUnread(
        firmId: UUID,
        threadId: UUID,
        member: String,
    )

    /** Incoming messages after [member]'s marker, per thread of [threadIds] (threads with none are left out). */
    fun unread(
        firmId: UUID,
        member: String,
        threadIds: List<UUID>,
    ): Map<UUID, Int>
}

class JdbcThreadReads(
    private val jdbc: JdbcClient,
) : ThreadReadStore {
    override fun markRead(
        firmId: UUID,
        threadId: UUID,
        member: String,
        at: Instant,
    ) {
        jdbc
            .sql(
                "insert into thread_member_read (firm_id, thread_id, member_sub, read_at) values (?, ?, ?, ?) " +
                    "on conflict (firm_id, thread_id, member_sub) do update set read_at = excluded.read_at",
            ).params(firmId, threadId, member, OffsetDateTime.ofInstant(at, ZoneOffset.UTC))
            .update()
    }

    override fun markUnread(
        firmId: UUID,
        threadId: UUID,
        member: String,
    ) {
        jdbc
            .sql("delete from thread_member_read where firm_id = ? and thread_id = ? and member_sub = ?")
            .params(firmId, threadId, member)
            .update()
    }

    override fun unread(
        firmId: UUID,
        member: String,
        threadIds: List<UUID>,
    ): Map<UUID, Int> {
        if (threadIds.isEmpty()) return emptyMap()
        return jdbc
            .sql(
                "select m.data ->> 'threadId' as thread, count(*) as n from message m " +
                    "where m.firm_id = :firm and m.data ->> 'threadId' in (:ids) and m.data ->> 'direction' = 'in' " +
                    "and not exists (select 1 from thread_member_read r where r.firm_id = m.firm_id " +
                    "and r.thread_id = cast(m.data ->> 'threadId' as uuid) and r.member_sub = :member and r.read_at >= m.created_at) " +
                    "group by 1",
            ).param("firm", firmId)
            .param("ids", threadIds.map { it.toString() })
            .param("member", member)
            .query { rs, _ -> UUID.fromString(rs.getString("thread")) to rs.getInt("n") }
            .list()
            .toMap()
    }
}
