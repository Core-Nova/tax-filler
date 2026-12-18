package bg.taxfiller.work.service

import bg.taxfiller.web.ForbiddenException
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.work.model.BookingRules
import bg.taxfiller.work.model.BookingSettings
import bg.taxfiller.work.model.BookingSetup
import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.WorkInterval
import bg.taxfiller.work.model.WorkPermissions
import bg.taxfiller.work.repository.BookingStore
import bg.taxfiller.work.repository.MemberCalendar
import java.time.Clock

/**
 * What a firm sets for the booking link (AF17): slot length, buffer, horizon, notice and the cancel window (`firm.manage`), and the
 * weekly working hours of each member (their own, or anyone's for `firm.manage`; only an active member has hours, else 404).
 * A member with no hours has no bookable time. Hours are in Europe/Sofia.
 */
class BookingAdminService(
    private val transactions: FirmTransactions,
    private val store: BookingStore,
    private val members: MemberCalendar,
    private val clock: Clock,
) {
    fun get(caller: Caller): BookingSetup =
        transactions.inFirm(caller.firmId) {
            val stored = store.settings(caller.firmId)
            BookingSetup(stored ?: BookingSettings.DEFAULT, stored != null, store.hours(caller.firmId))
        }

    fun saveSettings(
        caller: Caller,
        settings: BookingSettings,
    ) {
        val checked = BookingRules.settings(settings)
        transactions.inFirm(caller.firmId) { store.saveSettings(caller.firmId, checked, clock.instant(), caller.actorId) }
    }

    fun saveHours(
        caller: Caller,
        member: String,
        intervals: List<WorkInterval>,
    ) {
        if (member != caller.sub && !caller.may(WorkPermissions.FIRM_MANAGE)) throw ForbiddenException("not_own")
        val checked = BookingRules.hours(intervals)
        transactions.inFirm(caller.firmId) {
            if (member !in members.activeMembers(caller.firmId)) throw NotFoundException()
            store.replaceHours(caller.firmId, member, checked)
        }
    }
}
