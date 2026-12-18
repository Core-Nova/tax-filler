package bg.taxfiller.conversation.repository

import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.Date
import java.sql.Timestamp
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** An absence of one member as the cover needs it: its id (the auto-reply is once per absence) and its dates. */
data class AbsenceOn(
    val absenceId: UUID,
    val from: LocalDate,
    val to: LocalDate,
)

/** An absence that ended, with the account that covered. */
data class EndedAbsence(
    val from: LocalDate,
    val to: LocalDate,
    val coverSub: String?,
)

/** A triage item the cover took: its id, its thread and its status. */
data class HandedItem(
    val id: UUID,
    val threadId: UUID?,
    val status: String,
)

/** What absence cover (AF05) keeps and reads beyond the record tables; every call runs in the firm's transaction. */
interface AbsenceCoverStore {
    /** Keeps the client group's lead and (AF04) backup, replacing what was kept before. */
    fun leadChanged(
        firmId: UUID,
        clientId: UUID,
        leadSub: String?,
        backupSub: String? = null,
    )

    fun leadOf(
        firmId: UUID,
        clientId: UUID,
    ): String?

    /** The client group's backup (AF04), or null. */
    fun backupOf(
        firmId: UUID,
        clientId: UUID,
    ): String?

    /** The absence of [memberSub] that covers [day] and ends last, or null. */
    fun absenceOn(
        firmId: UUID,
        memberSub: String,
        day: LocalDate,
    ): AbsenceOn?

    /** Claims the notice for ([threadId], [absenceId]); false when it was claimed before. */
    fun claimNotice(
        firmId: UUID,
        threadId: UUID,
        absenceId: UUID,
        at: Instant,
    ): Boolean

    /** Gives a claim back (the mail could not be handed over), so the next message tries again. */
    fun releaseNotice(
        firmId: UUID,
        threadId: UUID,
        absenceId: UUID,
    )

    /** The latest absence of [memberSub] that ended on or after [notBefore] and before [day]. */
    fun lastEnded(
        firmId: UUID,
        memberSub: String,
        day: LocalDate,
        notBefore: LocalDate,
    ): EndedAbsence?

    /** Triage items the cover took for [memberSub] and last changed on or after [since]. */
    fun handled(
        firmId: UUID,
        memberSub: String,
        since: Instant,
    ): List<HandedItem>
}

class JdbcAbsenceCoverStore(
    private val jdbc: JdbcClient,
) : AbsenceCoverStore {
    override fun leadChanged(
        firmId: UUID,
        clientId: UUID,
        leadSub: String?,
        backupSub: String?,
    ) {
        jdbc
            .sql(
                """
                insert into client_lead (firm_id, client_id, lead_sub, backup_sub) values (?, ?, ?, ?)
                on conflict (firm_id, client_id) do update set lead_sub = excluded.lead_sub, backup_sub = excluded.backup_sub
                """.trimIndent(),
            ).params(firmId, clientId, leadSub, backupSub)
            .update()
    }

    override fun backupOf(
        firmId: UUID,
        clientId: UUID,
    ): String? =
        jdbc
            .sql("select backup_sub from client_lead where firm_id = ? and client_id = ?")
            .params(firmId, clientId)
            .query(String::class.java)
            .optional()
            .orElse(null)

    override fun leadOf(
        firmId: UUID,
        clientId: UUID,
    ): String? =
        jdbc
            .sql("select lead_sub from client_lead where firm_id = ? and client_id = ?")
            .params(firmId, clientId)
            .query(String::class.java)
            .optional()
            .orElse(null)

    override fun absenceOn(
        firmId: UUID,
        memberSub: String,
        day: LocalDate,
    ): AbsenceOn? =
        jdbc
            .sql(
                "select a.absence_id, a.from_date, a.to_date from member_absence a " +
                    "join member_directory m on m.firm_id = a.firm_id and m.membership_id = a.membership_id " +
                    "where a.firm_id = ? and m.account_sub = ? and a.from_date <= ? and a.to_date >= ? " +
                    "order by a.to_date desc, a.absence_id limit 1",
            ).params(firmId, memberSub, Date.valueOf(day), Date.valueOf(day))
            .query { rs, _ ->
                AbsenceOn(
                    rs.getObject("absence_id", UUID::class.java),
                    rs.getDate("from_date").toLocalDate(),
                    rs.getDate("to_date").toLocalDate(),
                )
            }.optional()
            .orElse(null)

    override fun claimNotice(
        firmId: UUID,
        threadId: UUID,
        absenceId: UUID,
        at: Instant,
    ): Boolean =
        jdbc
            .sql(
                "insert into absence_notice (firm_id, thread_id, absence_id, sent_at) values (?, ?, ?, ?) " +
                    "on conflict (firm_id, thread_id, absence_id) do nothing",
            ).params(firmId, threadId, absenceId, Timestamp.from(at))
            .update() == 1

    override fun releaseNotice(
        firmId: UUID,
        threadId: UUID,
        absenceId: UUID,
    ) {
        jdbc
            .sql("delete from absence_notice where firm_id = ? and thread_id = ? and absence_id = ?")
            .params(firmId, threadId, absenceId)
            .update()
    }

    override fun lastEnded(
        firmId: UUID,
        memberSub: String,
        day: LocalDate,
        notBefore: LocalDate,
    ): EndedAbsence? =
        jdbc
            .sql(
                "select a.from_date, a.to_date, c.account_sub as cover_sub from member_absence a " +
                    "join member_directory m on m.firm_id = a.firm_id and m.membership_id = a.membership_id " +
                    "left join member_directory c on c.firm_id = a.firm_id and c.membership_id = a.cover_membership_id " +
                    "where a.firm_id = ? and m.account_sub = ? and a.to_date < ? and a.to_date >= ? order by a.to_date desc limit 1",
            ).params(firmId, memberSub, Date.valueOf(day), Date.valueOf(notBefore))
            .query { rs, _ ->
                EndedAbsence(rs.getDate("from_date").toLocalDate(), rs.getDate("to_date").toLocalDate(), rs.getString("cover_sub"))
            }.optional()
            .orElse(null)

    override fun handled(
        firmId: UUID,
        memberSub: String,
        since: Instant,
    ): List<HandedItem> =
        jdbc
            .sql(
                "select t.id, t.status, t.data ->> 'threadId' as thread_id from triage_item t " +
                    "where t.firm_id = ? and t.data ->> 'coveredFor' = ? and t.updated_at >= ? order by t.updated_at, t.id",
            ).params(firmId, memberSub, Timestamp.from(since))
            .query { rs, _ ->
                HandedItem(rs.getObject("id", UUID::class.java), rs.getString("thread_id")?.let(UUID::fromString), rs.getString("status"))
            }.list()
}
