package bg.taxfiller.work.service

import bg.taxfiller.web.NotFoundException
import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.MemberRates
import bg.taxfiller.work.model.RateCards
import bg.taxfiller.work.model.ServiceRates
import bg.taxfiller.work.model.TimeRounding
import bg.taxfiller.work.model.TimeRoundingMode
import bg.taxfiller.work.model.ValidationFailedException
import bg.taxfiller.work.repository.MemberCalendar
import bg.taxfiller.work.repository.RateStore
import java.math.BigDecimal
import java.math.RoundingMode
import java.time.Clock
import java.util.UUID

/** What time settings read besides the rate store: who the firm's active members are, and who may see costs. */
data class TimeSettingsPorts(
    val rates: RateStore,
    val calendar: MemberCalendar,
    val permissions: FirmPermissions,
)

/**
 * AF24: the firm's rounding rule of a timer, the billable rates per member and per service, and the internal cost rate per
 * member. Anyone in the firm reads the rounding and the billable rates; the cost rates are read and every setting is
 * changed with `firm.manage` only (a member who may not manage never receives a cost rate). Rates are decimals from 0
 * to 10 000 with two places in the currency of the rule pack (400 `invalid`); a member's rates need an active member
 * (else 404). A rate changed later does not reprice entries already logged ([TimeValueRecorder]).
 */
class TimeSettingsService(
    private val transactions: FirmTransactions,
    private val ports: TimeSettingsPorts,
    private val clock: Clock,
) {
    /** The cards, and whether the caller may see cost rates (when not, [RateCards.members] carry no cost rate). */
    fun get(caller: Caller): Pair<RateCards, Boolean> {
        val cards = transactions.inFirm(caller.firmId) { ports.rates.cards(caller.firmId) }
        val manager = ports.permissions.holds(caller, FIRM_MANAGE)
        if (manager) return cards to true
        return cards.copy(members = cards.members.mapValues { MemberRates(it.value.billableRate, null) }) to false
    }

    fun setRounding(
        caller: Caller,
        minutes: Int?,
        mode: String?,
    ) {
        val step = minutes ?: throw ValidationFailedException(MINUTES, "required")
        if (step !in TimeRounding.STEPS) throw ValidationFailedException(MINUTES, "invalid")
        val rounding = TimeRoundingMode.of(mode) ?: throw ValidationFailedException(MODE, "invalid")
        transactions.inFirm(caller.firmId) {
            ports.rates.saveRounding(caller.firmId, TimeRounding(step, rounding), clock.instant(), caller.actorId)
        }
    }

    /** Sets (or, both null, takes away) a member's billable and cost rate. */
    fun setMember(
        caller: Caller,
        member: UUID,
        billableRate: BigDecimal?,
        costRate: BigDecimal?,
    ) {
        val rates = MemberRates(billableRate?.let { checked(it, BILLABLE_RATE) }, costRate?.let { checked(it, COST_RATE) })
        transactions.inFirm(caller.firmId) {
            val anything = rates.billableRate != null || rates.costRate != null
            if (anything && member.toString() !in ports.calendar.activeMembers(caller.firmId)) throw NotFoundException()
            ports.rates.saveMember(caller.firmId, member.toString(), rates, clock.instant(), caller.actorId)
        }
    }

    /** Sets (or, both null, takes away) a service's billable rate and whether its time is billable by default. */
    fun setService(
        caller: Caller,
        serviceKey: String,
        billableRate: BigDecimal?,
        billable: Boolean?,
    ) {
        if (!SERVICE_KEY.matches(serviceKey)) throw ValidationFailedException(SERVICE, "invalid")
        val rates = ServiceRates(billableRate?.let { checked(it, BILLABLE_RATE) }, billable)
        transactions.inFirm(caller.firmId) { ports.rates.saveService(caller.firmId, serviceKey, rates, clock.instant(), caller.actorId) }
    }

    private fun checked(
        rate: BigDecimal,
        field: String,
    ): BigDecimal {
        if (rate.signum() < 0 || rate > MAX_RATE || rate.stripTrailingZeros().scale() > 2) throw ValidationFailedException(field, "invalid")
        return rate.setScale(2, RoundingMode.HALF_UP)
    }

    companion object {
        const val FIRM_MANAGE = "firm.manage"
        private const val MINUTES = "minutes"
        private const val MODE = "mode"
        private const val SERVICE = "serviceKey"
        private const val BILLABLE_RATE = "billableRate"
        private const val COST_RATE = "costRate"
        private val MAX_RATE: BigDecimal = BigDecimal.valueOf(10000)
        private val SERVICE_KEY = Regex("^[a-z][a-z0-9_-]{0,39}$")
    }
}
