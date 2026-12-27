package bg.taxfiller.work.service

import bg.taxfiller.records.AbsenceProjection
import bg.taxfiller.work.repository.BookingStore
import bg.taxfiller.work.repository.MemberCalendar
import java.time.Clock
import java.util.UUID

/**
 * Whom the firm's side of something is for (TX30, AX11): the preparer of the work; without one the client's lead, else the
 * backup, else the only member of a firm of one. Members who left are passed over, and a person away today is replaced by
 * their cover.
 */
class ResponsibleMember(
    private val teams: BookingStore,
    private val members: MemberCalendar,
    private val absences: AbsenceProjection,
    private val clock: Clock,
) {
    /** The active members of the firm, for asking about several records at once. */
    fun active(firmId: UUID): Set<String> = members.activeMembers(firmId).toSet()

    fun of(
        firmId: UUID,
        preparer: String?,
        clientId: UUID?,
        active: Set<String> = active(firmId),
    ): String? {
        val team = clientId?.let { teams.team(firmId, it) }
        val person =
            listOfNotNull(preparer, team?.leadId, team?.backupId).firstOrNull { active.isEmpty() || it in active }
                ?: active.singleOrNull()
                ?: return null
        return absences.coverFor(firmId, person, clientId, clock.instant()) ?: person
    }
}
