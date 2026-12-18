package bg.taxfiller.work.repository

import bg.taxfiller.work.model.AttendeeKind
import bg.taxfiller.work.model.CalendarMeeting
import bg.taxfiller.work.model.MeetingAttendee
import bg.taxfiller.work.model.Response
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.ResultSet
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/** Who is looking at a range of meetings: the account, and whether restricted clients' meetings are shown to them. */
data class CalendarViewer(
    val sub: String,
    val seeRestricted: Boolean,
)

/** The calendar tables (AF16): meetings, their attendees, the reminders sent and the answer links used. Callers bind the firm first. */
interface CalendarStore {
    fun insert(meeting: CalendarMeeting)

    /** Writes [meeting]'s fields and its attendees as they are now. */
    fun save(meeting: CalendarMeeting)

    fun find(
        firmId: UUID,
        id: UUID,
        forUpdate: Boolean,
    ): CalendarMeeting?

    /**
     * The meetings that start in [from] until [to] (or end after [from]), of the firm, the viewer's own first: [onlyOf] set keeps the ones
     * that account organises or is invited to. A restricted client's meeting is left out unless the viewer sees restricted clients, is
     * the organiser or is invited.
     */
    fun between(
        firmId: UUID,
        from: Instant,
        to: Instant,
        viewer: CalendarViewer,
        onlyOf: String?,
    ): List<CalendarMeeting>

    /** Whether [clientId] is a restricted client the account [viewer] is not assigned to. */
    fun hiddenFrom(
        firmId: UUID,
        clientId: UUID,
        viewer: String,
    ): Boolean

    /** Sets one attendee's answer; false when the account is not invited. */
    fun respond(
        firmId: UUID,
        meetingId: UUID,
        account: String,
        response: Response,
        at: Instant,
    ): Boolean

    /** Notes that the answer-link [tokenId] was used; false when it had been. */
    fun markRsvpUsed(
        firmId: UUID,
        meetingId: UUID,
        tokenId: UUID,
        at: Instant,
    ): Boolean

    /** The firms with a scheduled meeting that starts between [from] and [to] (the sweep: no firm bound). */
    fun firmsWithMeetingsBetween(
        from: Instant,
        to: Instant,
    ): List<UUID>

    /** The firm's scheduled meetings that start between [from] and [to], earliest first. */
    fun scheduledBetween(
        firmId: UUID,
        from: Instant,
        to: Instant,
    ): List<CalendarMeeting>

    /** Notes that the reminder [minutes] before [start] went out for [meetingId]; false when it had. */
    fun markReminderSent(
        firmId: UUID,
        meetingId: UUID,
        start: Instant,
        minutes: Int,
        at: Instant,
    ): Boolean
}

class JdbcCalendarStore(
    private val jdbc: JdbcClient,
) : CalendarStore {
    override fun insert(meeting: CalendarMeeting) {
        jdbc
            .sql(
                """
                insert into calendar_meeting (id, firm_id, organiser_sub, client_id, title, starts_at, ends_at, time_zone, location,
                    video_url, reminders, status, sequence, version, created_at, updated_at)
                values (:id, :firm, :organiser, :client, :title, :start, :end, :zone, :location, :video, :reminders, :status,
                    :sequence, :version, :created, :updated)
                """.trimIndent(),
            ).params(parameters(meeting))
            .update()
        writeAttendees(meeting)
    }

    override fun save(meeting: CalendarMeeting) {
        jdbc
            .sql(
                """
                update calendar_meeting set title = :title, starts_at = :start, ends_at = :end, time_zone = :zone,
                    location = :location, video_url = :video, reminders = :reminders, status = :status, sequence = :sequence,
                    version = :version, client_id = :client, organiser_sub = :organiser, updated_at = :updated
                where firm_id = :firm and id = :id
                """.trimIndent(),
            ).params(parameters(meeting))
            .update()
        writeAttendees(meeting)
    }

    private fun parameters(meeting: CalendarMeeting): Map<String, Any?> =
        mapOf(
            "id" to meeting.id,
            "firm" to meeting.firmId,
            "organiser" to meeting.organiserId,
            "client" to meeting.clientId,
            "title" to meeting.title,
            "start" to Timestamp.from(meeting.start),
            "end" to Timestamp.from(meeting.end),
            "zone" to meeting.timeZone,
            "location" to meeting.location,
            "video" to meeting.videoUrl,
            "reminders" to meeting.reminders.toTypedArray(),
            "status" to meeting.status,
            "sequence" to meeting.sequence,
            "version" to meeting.version,
            "created" to Timestamp.from(meeting.createdAt),
            "updated" to Timestamp.from(meeting.updatedAt),
        )

    /** Keeps the answers of attendees that stay, adds the new ones and drops the others. */
    private fun writeAttendees(meeting: CalendarMeeting) {
        val ids = meeting.attendees.map { it.accountId }.toTypedArray()
        jdbc
            .sql("delete from calendar_attendee where firm_id = :firm and meeting_id = :id and not (account_sub = any(:keep))")
            .param("firm", meeting.firmId)
            .param("id", meeting.id)
            .param("keep", ids)
            .update()
        meeting.attendees.forEach {
            jdbc
                .sql(
                    """
                    insert into calendar_attendee (firm_id, meeting_id, account_sub, kind, response, responded_at)
                    values (:firm, :id, :account, :kind, :response, :at)
                    on conflict (meeting_id, account_sub) do update set kind = excluded.kind, response = excluded.response,
                        responded_at = excluded.responded_at
                    """.trimIndent(),
                ).param("firm", meeting.firmId)
                .param("id", meeting.id)
                .param("account", it.accountId)
                .param("kind", it.kind.code)
                .param("response", it.response.code)
                .param("at", it.respondedAt?.let(Timestamp::from))
                .update()
        }
    }

    override fun find(
        firmId: UUID,
        id: UUID,
        forUpdate: Boolean,
    ): CalendarMeeting? =
        jdbc
            .sql("select * from calendar_meeting where firm_id = :firm and id = :id" + if (forUpdate) " for update" else "")
            .param("firm", firmId)
            .param("id", id)
            .query { rs, _ -> row(rs) }
            .optional()
            .orElse(null)
            ?.let { withAttendees(firmId, listOf(it)).single() }

    override fun between(
        firmId: UUID,
        from: Instant,
        to: Instant,
        viewer: CalendarViewer,
        onlyOf: String?,
    ): List<CalendarMeeting> {
        val rows =
            jdbc
                .sql(
                    """
                    select m.* from calendar_meeting m
                    where m.firm_id = :firm and m.starts_at < :to and m.ends_at >= :from
                      and (cast(:only as text) is null or m.organiser_sub = :only
                           or exists (select 1 from calendar_attendee a where a.meeting_id = m.id and a.account_sub = :only))
                      and (cast(:see as boolean) or m.client_id is null or m.organiser_sub = :viewer
                           or exists (select 1 from calendar_attendee a where a.meeting_id = m.id and a.account_sub = :viewer)
                           or not exists (select 1 from client_access ca where ca.firm_id = m.firm_id and ca.client_id = m.client_id
                                          and ca.restricted and not (cast(:viewer as text) = any(ca.members))))
                    order by m.starts_at, m.id
                    """.trimIndent(),
                ).param("firm", firmId)
                .param("from", Timestamp.from(from))
                .param("to", Timestamp.from(to))
                .param("only", onlyOf)
                .param("see", viewer.seeRestricted)
                .param("viewer", viewer.sub)
                .query { rs, _ -> row(rs) }
                .list()
        return withAttendees(firmId, rows)
    }

    override fun hiddenFrom(
        firmId: UUID,
        clientId: UUID,
        viewer: String,
    ): Boolean =
        jdbc
            .sql(
                "select count(*) from client_access ca where ca.firm_id = :firm and ca.client_id = :client and ca.restricted " +
                    "and not (cast(:viewer as text) = any(ca.members))",
            ).param("firm", firmId)
            .param("client", clientId)
            .param("viewer", viewer)
            .query(Int::class.java)
            .single() > 0

    override fun respond(
        firmId: UUID,
        meetingId: UUID,
        account: String,
        response: Response,
        at: Instant,
    ): Boolean =
        jdbc
            .sql(
                "update calendar_attendee set response = :response, responded_at = :at " +
                    "where firm_id = :firm and meeting_id = :id and account_sub = :account",
            ).param("response", response.code)
            .param("at", Timestamp.from(at))
            .param("firm", firmId)
            .param("id", meetingId)
            .param("account", account)
            .update() == 1

    override fun markRsvpUsed(
        firmId: UUID,
        meetingId: UUID,
        tokenId: UUID,
        at: Instant,
    ): Boolean =
        jdbc
            .sql(
                "insert into calendar_rsvp_use (token_id, firm_id, meeting_id, used_at) values (:token, :firm, :id, :at) " +
                    "on conflict do nothing",
            ).param("token", tokenId)
            .param("firm", firmId)
            .param("id", meetingId)
            .param("at", Timestamp.from(at))
            .update() == 1

    override fun firmsWithMeetingsBetween(
        from: Instant,
        to: Instant,
    ): List<UUID> {
        jdbc.sql("select set_config('app.calendar_sweep', 'on', true)").query(String::class.java).single()
        return jdbc
            .sql(
                "select distinct firm_id from calendar_meeting where status = 'scheduled' and starts_at > :from and starts_at <= :to order by 1",
            ).param("from", Timestamp.from(from))
            .param("to", Timestamp.from(to))
            .query(UUID::class.java)
            .list()
    }

    override fun scheduledBetween(
        firmId: UUID,
        from: Instant,
        to: Instant,
    ): List<CalendarMeeting> =
        withAttendees(
            firmId,
            jdbc
                .sql(
                    "select * from calendar_meeting where firm_id = :firm and status = 'scheduled' and starts_at > :from " +
                        "and starts_at <= :to order by starts_at, id",
                ).param("firm", firmId)
                .param("from", Timestamp.from(from))
                .param("to", Timestamp.from(to))
                .query { rs, _ -> row(rs) }
                .list(),
        )

    override fun markReminderSent(
        firmId: UUID,
        meetingId: UUID,
        start: Instant,
        minutes: Int,
        at: Instant,
    ): Boolean =
        jdbc
            .sql(
                "insert into calendar_reminder_sent (firm_id, meeting_id, starts_at, minutes, sent_at) " +
                    "values (:firm, :id, :start, :minutes, :at) on conflict do nothing",
            ).param("firm", firmId)
            .param("id", meetingId)
            .param("start", Timestamp.from(start))
            .param("minutes", minutes)
            .param("at", Timestamp.from(at))
            .update() == 1

    private fun withAttendees(
        firmId: UUID,
        meetings: List<CalendarMeeting>,
    ): List<CalendarMeeting> {
        if (meetings.isEmpty()) return meetings
        val byMeeting =
            jdbc
                .sql(
                    "select meeting_id, account_sub, kind, response, responded_at from calendar_attendee " +
                        "where firm_id = :firm and meeting_id = any(:ids) order by account_sub",
                ).param("firm", firmId)
                .param("ids", meetings.map { it.id }.toTypedArray())
                .query { rs, _ ->
                    rs.getObject("meeting_id", UUID::class.java) to
                        MeetingAttendee(
                            rs.getString("account_sub"),
                            AttendeeKind.fromCode(rs.getString("kind")),
                            Response.fromCode(rs.getString("response")) ?: Response.NEEDS_ACTION,
                            rs.getTimestamp("responded_at")?.toInstant(),
                        )
                }.list()
                .groupBy({ it.first }, { it.second })
        return meetings.map { it.copy(attendees = byMeeting[it.id].orEmpty()) }
    }

    private fun row(rs: ResultSet): CalendarMeeting =
        CalendarMeeting(
            id = rs.getObject("id", UUID::class.java),
            firmId = rs.getObject("firm_id", UUID::class.java),
            organiserId = rs.getString("organiser_sub"),
            clientId = rs.getObject("client_id", UUID::class.java),
            title = rs.getString("title"),
            start = rs.getTimestamp("starts_at").toInstant(),
            end = rs.getTimestamp("ends_at").toInstant(),
            timeZone = rs.getString("time_zone"),
            location = rs.getString("location"),
            videoUrl = rs.getString("video_url"),
            reminders = (rs.getArray("reminders").array as Array<*>).map { (it as Number).toInt() },
            status = rs.getString("status"),
            sequence = rs.getInt("sequence"),
            version = rs.getInt("version"),
            attendees = emptyList(),
            createdAt = rs.getTimestamp("created_at").toInstant(),
            updatedAt = rs.getTimestamp("updated_at").toInstant(),
        )
}
