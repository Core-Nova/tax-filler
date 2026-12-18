package bg.taxfiller.work.repository

import bg.taxfiller.work.model.Booking
import bg.taxfiller.work.model.BookingSettings
import bg.taxfiller.work.model.BookingSlot
import bg.taxfiller.work.model.ClientTeam
import bg.taxfiller.work.model.WorkInterval
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.ResultSet
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/** The tables of the client booking link (AF17): the firm's rules, members' hours, client teams and bookings. Callers bind the firm first. */
interface BookingStore {
    fun settings(firmId: UUID): BookingSettings?

    fun saveSettings(
        firmId: UUID,
        settings: BookingSettings,
        at: Instant,
        by: String,
    )

    /** Every member's weekly hours of the firm, by account id. */
    fun hours(firmId: UUID): Map<String, List<WorkInterval>>

    fun hoursOf(
        firmId: UUID,
        members: Collection<String>,
    ): Map<String, List<WorkInterval>>

    /** Replaces [member]'s weekly hours (empty: none). */
    fun replaceHours(
        firmId: UUID,
        member: String,
        intervals: List<WorkInterval>,
    )

    fun team(
        firmId: UUID,
        clientId: UUID,
    ): ClientTeam?

    /** Replaces the team of a client group (null lead, null backup and no members: the row goes). */
    fun saveTeam(
        firmId: UUID,
        clientId: UUID,
        team: ClientTeam,
    )

    /** Whether [account] has an active portal access on [clientId] (any right). */
    fun hasPortalAccess(
        firmId: UUID,
        account: String,
        clientId: UUID,
    ): Boolean

    /** Takes the lock that orders bookings of one member's time until the transaction ends. */
    fun lockMember(
        firmId: UUID,
        member: String,
    )

    fun insert(booking: Booking)

    fun find(
        firmId: UUID,
        id: UUID,
        forUpdate: Boolean,
    ): Booking?

    /** The contact's bookings that are still booked and end after [from], earliest first. */
    fun upcomingOf(
        firmId: UUID,
        contact: String,
        clientId: UUID?,
        from: Instant,
    ): List<Booking>

    /** Moves a booked row to the member and time of [slot]. */
    fun reschedule(
        firmId: UUID,
        id: UUID,
        slot: BookingSlot,
        at: Instant,
    )

    fun cancel(
        firmId: UUID,
        id: UUID,
        at: Instant,
    )
}

class JdbcBookingStore(
    private val jdbc: JdbcClient,
) : BookingStore {
    override fun settings(firmId: UUID): BookingSettings? =
        jdbc
            .sql("select * from booking_setting where firm_id = :firm")
            .param("firm", firmId)
            .query { rs, _ ->
                BookingSettings(
                    rs.getInt("slot_minutes"),
                    rs.getInt("buffer_minutes"),
                    rs.getInt("horizon_weeks"),
                    rs.getInt("notice_hours"),
                    rs.getInt("cancel_hours"),
                )
            }.optional()
            .orElse(null)

    override fun saveSettings(
        firmId: UUID,
        settings: BookingSettings,
        at: Instant,
        by: String,
    ) {
        jdbc
            .sql(
                """
                insert into booking_setting (firm_id, slot_minutes, buffer_minutes, horizon_weeks, notice_hours, cancel_hours, updated_at, updated_by)
                values (:firm, :slot, :buffer, :horizon, :notice, :cancel, :at, :by)
                on conflict (firm_id) do update set slot_minutes = excluded.slot_minutes, buffer_minutes = excluded.buffer_minutes,
                    horizon_weeks = excluded.horizon_weeks, notice_hours = excluded.notice_hours, cancel_hours = excluded.cancel_hours,
                    updated_at = excluded.updated_at, updated_by = excluded.updated_by
                """.trimIndent(),
            ).param("firm", firmId)
            .param("slot", settings.slotMinutes)
            .param("buffer", settings.bufferMinutes)
            .param("horizon", settings.horizonWeeks)
            .param("notice", settings.noticeHours)
            .param("cancel", settings.cancelHours)
            .param("at", Timestamp.from(at))
            .param("by", by)
            .update()
    }

    override fun hours(firmId: UUID): Map<String, List<WorkInterval>> =
        jdbc
            .sql(
                "select member_sub, weekday, start_minute, end_minute from booking_hours where firm_id = :firm order by member_sub, weekday, start_minute",
            ).param("firm", firmId)
            .query { rs, _ -> rs.getString("member_sub") to interval(rs) }
            .list()
            .groupBy({ it.first }, { it.second })

    override fun hoursOf(
        firmId: UUID,
        members: Collection<String>,
    ): Map<String, List<WorkInterval>> {
        if (members.isEmpty()) return emptyMap()
        return jdbc
            .sql(
                "select member_sub, weekday, start_minute, end_minute from booking_hours " +
                    "where firm_id = :firm and member_sub = any(:members) order by member_sub, weekday, start_minute",
            ).param("firm", firmId)
            .param("members", members.toTypedArray())
            .query { rs, _ -> rs.getString("member_sub") to interval(rs) }
            .list()
            .groupBy({ it.first }, { it.second })
    }

    private fun interval(rs: ResultSet) = WorkInterval(rs.getInt("weekday"), rs.getInt("start_minute"), rs.getInt("end_minute"))

    override fun replaceHours(
        firmId: UUID,
        member: String,
        intervals: List<WorkInterval>,
    ) {
        jdbc
            .sql("delete from booking_hours where firm_id = :firm and member_sub = :member")
            .param("firm", firmId)
            .param("member", member)
            .update()
        intervals.forEach {
            jdbc
                .sql(
                    "insert into booking_hours (firm_id, member_sub, weekday, start_minute, end_minute) " +
                        "values (:firm, :member, :day, :start, :end)",
                ).param("firm", firmId)
                .param("member", member)
                .param("day", it.weekday)
                .param("start", it.startMinute)
                .param("end", it.endMinute)
                .update()
        }
    }

    override fun team(
        firmId: UUID,
        clientId: UUID,
    ): ClientTeam? =
        jdbc
            .sql("select lead_sub, backup_sub, members from client_team where firm_id = :firm and client_id = :client")
            .param("firm", firmId)
            .param("client", clientId)
            .query { rs, _ ->
                ClientTeam(
                    rs.getString("lead_sub"),
                    rs.getString("backup_sub"),
                    (rs.getArray("members").array as Array<*>).map { it.toString() }.toSet(),
                )
            }.optional()
            .orElse(null)

    override fun saveTeam(
        firmId: UUID,
        clientId: UUID,
        team: ClientTeam,
    ) {
        if (team.leadId == null && team.backupId == null && team.memberIds.isEmpty()) {
            jdbc
                .sql("delete from client_team where firm_id = :firm and client_id = :client")
                .param("firm", firmId)
                .param("client", clientId)
                .update()
            return
        }
        jdbc
            .sql(
                """
                insert into client_team (firm_id, client_id, lead_sub, backup_sub, members) values (:firm, :client, :lead, :backup, :members)
                on conflict (firm_id, client_id) do update set lead_sub = excluded.lead_sub, backup_sub = excluded.backup_sub,
                    members = excluded.members
                """.trimIndent(),
            ).param("firm", firmId)
            .param("client", clientId)
            .param("lead", team.leadId)
            .param("backup", team.backupId)
            .param("members", team.memberIds.sorted().toTypedArray())
            .update()
    }

    override fun hasPortalAccess(
        firmId: UUID,
        account: String,
        clientId: UUID,
    ): Boolean =
        jdbc
            .sql("select count(*) from portal_access where firm_id = :firm and account_sub = :account and client_id = :client")
            .param("firm", firmId)
            .param("account", account)
            .param("client", clientId)
            .query(Int::class.java)
            .single() > 0

    override fun lockMember(
        firmId: UUID,
        member: String,
    ) {
        jdbc
            .sql("select pg_advisory_xact_lock(hashtextextended(:key, 17))")
            .param("key", "booking:$firmId:$member")
            .query { _, _ -> 1 }
            .list()
    }

    override fun insert(booking: Booking) {
        jdbc
            .sql(
                """
                insert into booking (id, firm_id, meeting_id, member_sub, client_id, contact_sub, starts_at, ends_at, status, created_at, updated_at)
                values (:id, :firm, :meeting, :member, :client, :contact, :start, :end, :status, :created, :created)
                """.trimIndent(),
            ).param("id", booking.id)
            .param("firm", booking.firmId)
            .param("meeting", booking.meetingId)
            .param("member", booking.memberId)
            .param("client", booking.clientId)
            .param("contact", booking.contactId)
            .param("start", Timestamp.from(booking.start))
            .param("end", Timestamp.from(booking.end))
            .param("status", booking.status)
            .param("created", Timestamp.from(booking.createdAt))
            .update()
    }

    override fun find(
        firmId: UUID,
        id: UUID,
        forUpdate: Boolean,
    ): Booking? =
        jdbc
            .sql("select * from booking where firm_id = :firm and id = :id" + if (forUpdate) " for update" else "")
            .param("firm", firmId)
            .param("id", id)
            .query { rs, _ -> row(rs) }
            .optional()
            .orElse(null)

    override fun upcomingOf(
        firmId: UUID,
        contact: String,
        clientId: UUID?,
        from: Instant,
    ): List<Booking> =
        jdbc
            .sql(
                "select * from booking where firm_id = :firm and contact_sub = :contact and status = 'booked' and ends_at > :from " +
                    "and (cast(:client as uuid) is null or client_id = :client) order by starts_at, id",
            ).param("firm", firmId)
            .param("contact", contact)
            .param("client", clientId)
            .param("from", Timestamp.from(from))
            .query { rs, _ -> row(rs) }
            .list()

    override fun reschedule(
        firmId: UUID,
        id: UUID,
        slot: BookingSlot,
        at: Instant,
    ) {
        jdbc
            .sql(
                "update booking set member_sub = :member, starts_at = :start, ends_at = :end, updated_at = :at where firm_id = :firm and id = :id",
            ).param("member", slot.memberId)
            .param("start", Timestamp.from(slot.start))
            .param("end", Timestamp.from(slot.end))
            .param("at", Timestamp.from(at))
            .param("firm", firmId)
            .param("id", id)
            .update()
    }

    override fun cancel(
        firmId: UUID,
        id: UUID,
        at: Instant,
    ) {
        jdbc
            .sql("update booking set status = 'cancelled', cancelled_at = :at, updated_at = :at where firm_id = :firm and id = :id")
            .param("at", Timestamp.from(at))
            .param("firm", firmId)
            .param("id", id)
            .update()
    }

    private fun row(rs: ResultSet) =
        Booking(
            id = rs.getObject("id", UUID::class.java),
            firmId = rs.getObject("firm_id", UUID::class.java),
            meetingId = rs.getObject("meeting_id", UUID::class.java),
            memberId = rs.getString("member_sub"),
            clientId = rs.getObject("client_id", UUID::class.java),
            contactId = rs.getString("contact_sub"),
            start = rs.getTimestamp("starts_at").toInstant(),
            end = rs.getTimestamp("ends_at").toInstant(),
            status = rs.getString("status"),
            createdAt = rs.getTimestamp("created_at").toInstant(),
        )
}
