package bg.taxfiller.work.service

import bg.taxfiller.web.NotFoundException
import bg.taxfiller.work.event.WorkEventRecorder
import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.CapacitySettings
import bg.taxfiller.work.model.ValidationFailedException
import bg.taxfiller.work.repository.CapacitySettingStore
import bg.taxfiller.work.repository.MemberCalendar
import java.math.BigDecimal
import java.math.RoundingMode
import java.time.Clock
import java.util.UUID

/** What capacity reads about members: the weekly hours the firm set and who is in the firm and away (AF36). */
data class CapacityStores(
    val settings: CapacitySettingStore,
    val calendar: MemberCalendar,
)

/**
 * AF36: the weekly working hours of the firm (the default for everyone) and of single members (their own, for part-time
 * or extra hours; only an active member of the firm can be given hours, else 404). Hours are decimals with at most two places, from 0 to 80 (400 `invalid`); a member id is an account id. Every
 * change announces `work.capacity.changed.v1` in the same transaction, so insights-service plans the same weeks. A
 * member's absences are subtracted from these hours as before ([CapacityService]).
 */
class CapacitySettingService(
    private val transactions: FirmTransactions,
    private val stores: CapacityStores,
    private val events: WorkEventRecorder,
    private val clock: Clock,
    private val fallbackWeeklyHours: BigDecimal,
) {
    /** What the firm set, and the hours that apply to a member with neither. */
    fun get(caller: Caller): Pair<CapacitySettings, BigDecimal> =
        transactions.inFirm(caller.firmId) { stores.settings.settings(caller.firmId) } to fallbackWeeklyHours

    /** Sets the firm's default hours. */
    fun setDefault(
        caller: Caller,
        weeklyHours: BigDecimal?,
    ) = change(caller, null, weeklyHours)

    /** Sets [member]'s own hours, or takes them away when [weeklyHours] is null. */
    fun setMember(
        caller: Caller,
        member: UUID,
        weeklyHours: BigDecimal?,
    ) = change(caller, member.toString(), weeklyHours)

    private fun change(
        caller: Caller,
        member: String?,
        weeklyHours: BigDecimal?,
    ) {
        val hours = weeklyHours?.let(::checked)
        if (hours == null && member == null) throw ValidationFailedException(WEEKLY_HOURS, "required")
        transactions.inFirm(caller.firmId) {
            if (hours != null && member != null && member !in stores.calendar.activeMembers(caller.firmId)) throw NotFoundException()
            if (hours == null) {
                stores.settings.remove(caller.firmId, member!!)
            } else {
                stores.settings.save(caller.firmId, member, hours, clock.instant(), caller.actorId)
            }
            events.capacityChanged(caller.eventActorId, caller.firmId, member, hours)
        }
    }

    private fun checked(hours: BigDecimal): BigDecimal {
        if (hours.signum() < 0 || hours > MAX_HOURS || hours.stripTrailingZeros().scale() > 2) {
            throw ValidationFailedException(WEEKLY_HOURS, "invalid")
        }
        return hours.setScale(2, RoundingMode.HALF_UP)
    }

    private companion object {
        const val WEEKLY_HOURS = "weeklyHours"
        val MAX_HOURS: BigDecimal = BigDecimal.valueOf(80)
    }
}
