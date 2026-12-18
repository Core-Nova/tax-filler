package bg.taxfiller.records

import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.Date
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** One absence as identity announces it (`identity.member.absence_set.v1`): membership ids and dates, never a reason. */
data class AnnouncedAbsence(
    val absenceId: UUID,
    val membershipId: UUID,
    val from: LocalDate,
    val to: LocalDate,
    val coverMembershipId: UUID?,
)

/**
 * A firm service's copy of identity's memberships and absences (`member_directory` and `member_absence`,
 * [RecordsSchema.ABSENCE_TABLES]), and who covers a member today by [AbsenceCover]. Every call runs in the caller's
 * transaction with the firm bound. A removed absence keeps its row without dates: identity's events come through
 * separate consumers, so a late or redelivered `absence_set` must not bring it back.
 */
class AbsenceProjection(
    private val jdbc: JdbcClient,
    private val access: AccessProjection,
) {
    /** Membership [membershipId] is the account [accountSub] (the id records use). */
    fun membershipKnown(
        firmId: UUID,
        membershipId: UUID,
        accountSub: String,
    ) {
        jdbc
            .sql(
                """
                insert into member_directory (firm_id, membership_id, account_sub) values (?, ?, ?)
                on conflict (firm_id, membership_id) do update set account_sub = excluded.account_sub
                """.trimIndent(),
            ).params(firmId, membershipId, accountSub)
            .update()
    }

    /** Keeps [absence], replacing what was announced for its id before; nothing when it was removed already. */
    fun absenceSet(
        firmId: UUID,
        absence: AnnouncedAbsence,
    ) {
        jdbc
            .sql(
                """
                insert into member_absence (firm_id, absence_id, membership_id, from_date, to_date, cover_membership_id)
                values (?, ?, ?, ?, ?, ?)
                on conflict (firm_id, absence_id) do update set membership_id = excluded.membership_id,
                    from_date = excluded.from_date, to_date = excluded.to_date, cover_membership_id = excluded.cover_membership_id
                where member_absence.from_date is not null
                """.trimIndent(),
            ).params(
                firmId,
                absence.absenceId,
                absence.membershipId,
                Date.valueOf(absence.from),
                Date.valueOf(absence.to),
                absence.coverMembershipId,
            ).update()
    }

    /** Drops the dates and the cover of [absenceId], for good. */
    fun absenceRemoved(
        firmId: UUID,
        absenceId: UUID,
        membershipId: UUID,
    ) {
        jdbc
            .sql(
                """
                insert into member_absence (firm_id, absence_id, membership_id) values (?, ?, ?)
                on conflict (firm_id, absence_id) do update set from_date = null, to_date = null, cover_membership_id = null
                """.trimIndent(),
            ).params(firmId, absenceId, membershipId)
            .update()
    }

    /**
     * The account that takes what the system gives to [memberSub] at [now], or null when it stays with them. A cover
     * is active and, for a record of a restricted [clientId], assigned to it (roles are not known here, so a partner
     * who is not assigned does not cover a restricted client).
     */
    fun coverFor(
        firmId: UUID,
        memberSub: String,
        clientId: UUID?,
        now: Instant,
    ): String? {
        val day = AbsenceCover.dayOf(now)
        return AbsenceCover.coverOn(day, memberSub, absencesOn(firmId, day)) { access.mayTake(firmId, it, clientId) }
    }

    /** Whether [memberSub] may take a record of [clientId] at all: not deactivated here, assigned when it is restricted. */
    fun mayTake(
        firmId: UUID,
        memberSub: String,
        clientId: UUID?,
    ): Boolean = access.mayTake(firmId, memberSub, clientId)

    /**
     * Whether [memberSub] can take a record of [clientId] at [now]: not deactivated here, assigned when the client is
     * restricted, and not away that day (AF04: whether a client group's lead or backup is there to take its messages).
     */
    fun available(
        firmId: UUID,
        memberSub: String,
        clientId: UUID?,
        now: Instant,
    ): Boolean {
        if (!access.mayTake(firmId, memberSub, clientId)) return false
        return absencesOn(firmId, AbsenceCover.dayOf(now)).none { it.memberSub == memberSub }
    }

    private fun absencesOn(
        firmId: UUID,
        day: LocalDate,
    ): List<CoveredAbsence> =
        jdbc
            .sql(
                """
                select m.account_sub, a.from_date, a.to_date, c.account_sub as cover_sub
                from member_absence a
                join member_directory m on m.firm_id = a.firm_id and m.membership_id = a.membership_id
                left join member_directory c on c.firm_id = a.firm_id and c.membership_id = a.cover_membership_id
                where a.firm_id = ? and a.from_date <= ? and a.to_date >= ?
                order by a.from_date, a.absence_id
                """.trimIndent(),
            ).params(firmId, Date.valueOf(day), Date.valueOf(day))
            .query { rs, _ ->
                CoveredAbsence(
                    rs.getString("account_sub"),
                    rs.getDate("from_date").toLocalDate(),
                    rs.getDate("to_date").toLocalDate(),
                    rs.getString("cover_sub"),
                )
            }.list()
}
