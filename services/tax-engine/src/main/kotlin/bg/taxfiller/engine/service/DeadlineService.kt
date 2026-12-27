package bg.taxfiller.engine.service

import bg.taxfiller.engine.dto.DeadlinesResponse
import bg.taxfiller.engine.dto.EventTermResponse
import bg.taxfiller.engine.mapper.DeadlineMapper
import bg.taxfiller.engine.rules.DeadlineCalendar
import bg.taxfiller.engine.rules.RulePacks
import bg.taxfiller.jurisdiction.JurisdictionKey
import bg.taxfiller.web.NotFoundException
import org.springframework.stereotype.Service

/**
 * The deadlines of a tax year (AX11) as work-service turns them into records: every rule of the year's
 * `deadlines.yaml` expanded into one deadline per period, with the service keys and entity kinds of the obligations
 * that bring it. `due` is the statutory date, `effectiveDue` the working day it ends on (TX02). Also the last day of one
 * event term. Stores and reads no user data.
 */
@Service
class DeadlineService(
    private val packs: RulePacks,
) {
    fun deadlines(key: JurisdictionKey): DeadlinesResponse {
        val pack = packs.deadlines(key)
        val mapper = DeadlineMapper(pack, packs.holidays(key))
        return DeadlinesResponse(
            taxYear = pack.taxYear,
            currency = pack.currency,
            packVersion = packs.header(key).version,
            packChecksum = packs.checksum(key),
            nonWorkingDaysApplied = false,
            deadlines = DeadlineCalendar.occurrences(pack).map(mapper::deadline),
            obligations = pack.obligations.map(mapper::obligation),
            penalties = pack.penalties.map(mapper::penalty),
            corrections = DeadlineCalendar.correctionWindows(pack).map(mapper::correction),
            events = pack.events.map(mapper::event),
            facts = pack.facts.map(mapper::fact),
            holidays = mapper.holidayCalendar(),
        )
    }

    /**
     * The last day of the term [ruleKey] for an event on [eventDate] (ISO text). 404 `event_rule_unknown` for a key the
     * pack does not have, 400 `validation_failed` for a missing or impossible date or one far from the pack's year.
     */
    fun eventTerm(
        key: JurisdictionKey,
        ruleKey: String,
        eventDate: String?,
    ): EventTermResponse {
        val rule = packs.deadlines(key).event(ruleKey) ?: throw NotFoundException("event_rule_unknown")
        val date = IsoDates.parse(eventDate, key.taxYear)
        val holidays = packs.holidays(key)
        val end = DeadlineCalendar.termEnd(rule, date, holidays)
        return EventTermResponse(
            ruleKey = rule.key,
            eventDate = date,
            due = end.statutory,
            effectiveDue = end.effective.takeIf { holidays != null },
            legalRef = rule.legalRef,
            penalty = rule.penalty,
            verify = rule.verify,
        )
    }
}
