package bg.taxfiller.engine.mapper

import bg.taxfiller.engine.dto.ConditionItem
import bg.taxfiller.engine.dto.ConvertedAmounts
import bg.taxfiller.engine.dto.CorrectionItem
import bg.taxfiller.engine.dto.DeadlineItem
import bg.taxfiller.engine.dto.EventItem
import bg.taxfiller.engine.dto.EventTermItem
import bg.taxfiller.engine.dto.FactItem
import bg.taxfiller.engine.dto.HolidayCalendarItem
import bg.taxfiller.engine.dto.ObligationItem
import bg.taxfiller.engine.dto.PenaltyAmountItem
import bg.taxfiller.engine.dto.PenaltyItem
import bg.taxfiller.engine.dto.ServiceConditionItem
import bg.taxfiller.engine.rules.ConvertedFrom
import bg.taxfiller.engine.rules.CorrectionWindow
import bg.taxfiller.engine.rules.DeadlineCalendar
import bg.taxfiller.engine.rules.DeadlineOccurrence
import bg.taxfiller.engine.rules.DeadlinePack
import bg.taxfiller.engine.rules.EventRule
import bg.taxfiller.engine.rules.Fact
import bg.taxfiller.engine.rules.FactCondition
import bg.taxfiller.engine.rules.HolidayCalendar
import bg.taxfiller.engine.rules.Obligation
import bg.taxfiller.engine.rules.PenaltyAmount
import bg.taxfiller.engine.rules.PenaltyRange
import java.time.LocalDate

/** The entries of a [pack]'s `deadlines.yaml` as the API answers them; effective dates by [holidays] when the pack has them. */
class DeadlineMapper(
    private val pack: DeadlinePack,
    private val holidays: HolidayCalendar?,
) {
    /** The day a fine without a known payer is shown for: the last one of the tax year. */
    private val yearEnd = LocalDate.of(pack.taxYear, DECEMBER, LAST_DAY)

    fun deadline(occurrence: DeadlineOccurrence): DeadlineItem {
        val rule = occurrence.rule
        return DeadlineItem(
            ruleKey = rule.key,
            title = rule.title,
            serviceKeys = pack.serviceKeysOf(rule.key),
            entityKinds = pack.entityKindsOf(rule.key),
            period = occurrence.period,
            due = occurrence.due,
            effectiveDue = holidays?.let { DeadlineCalendar.effective(occurrence.due, rule.moves, it) },
            moves = rule.moves,
            once = rule.once,
            optional = rule.optional,
            conditions = rule.conditions.map(::condition),
            legalRef = rule.legalRef,
            penalty = rule.penalty,
            verify = rule.verify,
        )
    }

    fun obligation(o: Obligation): ObligationItem =
        ObligationItem(
            serviceKey = o.serviceKey,
            entityKinds = o.entityKinds,
            deadlines = o.deadlines,
            events = o.events,
            conditions = o.conditions.map { ServiceConditionItem(it.deadline, it.conditions.map(::condition)) },
        )

    fun event(rule: EventRule): EventItem =
        EventItem(
            ruleKey = rule.key,
            title = rule.title,
            event = rule.event,
            serviceKeys = pack.serviceKeysOfEvent(rule.key),
            term =
                EventTermItem(
                    days = rule.term.days,
                    workingDays = rule.term.workingDays,
                    months = rule.term.months,
                    dueInMonths = rule.term.due?.monthsAfterPeriod,
                    dueDay = rule.term.due?.day,
                    given = rule.term.given,
                    before = rule.term.before,
                ),
            moves = rule.moves,
            legalRef = rule.legalRef,
            penalty = rule.penalty,
            verify = rule.verify,
        )

    fun fact(f: Fact): FactItem = FactItem(f.key, f.type, f.title, f.perPeriod)

    fun holidayCalendar(): HolidayCalendarItem? = holidays?.let { HolidayCalendarItem(it.legalRef, it.shiftRef, it.verify) }

    fun correction(w: CorrectionWindow): CorrectionItem =
        CorrectionItem(
            returnRule = w.correction.returnRule,
            period = w.period,
            filingDeadline = w.filingDeadline,
            correctionLimit = w.correctionLimit,
            legalRef = w.correction.legalRef,
            verify = w.correction.verify,
        )

    fun penalty(p: PenaltyRange): PenaltyItem {
        val one = p.rangeOn(yearEnd)
        return PenaltyItem(
            key = p.key,
            legalRef = p.legalRef,
            min = one.min,
            max = one.max,
            repeatMax = one.repeatMax,
            convertedFrom = one.convertedFrom?.let(::converted),
            interest = p.interest,
            note = p.note,
            amounts = p.amounts.map(::amount),
            verify = p.verify,
        )
    }

    private fun amount(a: PenaltyAmount): PenaltyAmountItem =
        PenaltyAmountItem(
            validFrom = a.validFrom?.let(LocalDate::parse),
            validTo = a.validTo?.let(LocalDate::parse),
            entityKinds = a.entityKinds,
            who = a.who,
            min = a.min,
            max = a.max,
            repeatMin = a.repeatMin,
            repeatMax = a.repeatMax,
            convertedFrom = a.convertedFrom?.let(::converted),
            verify = a.verify,
        )

    private fun condition(c: FactCondition): ConditionItem = ConditionItem(c.fact, c.op, c.value)

    private fun converted(c: ConvertedFrom): ConvertedAmounts = ConvertedAmounts(c.currency, c.min, c.max, c.repeatMin, c.repeatMax)

    private companion object {
        const val DECEMBER = 12
        const val LAST_DAY = 31
    }
}
