package bg.taxfiller.engine.service

import bg.taxfiller.engine.dto.ConvertedAmounts
import bg.taxfiller.engine.dto.CorrectionItem
import bg.taxfiller.engine.dto.DeadlineItem
import bg.taxfiller.engine.dto.DeadlinesResponse
import bg.taxfiller.engine.dto.ObligationItem
import bg.taxfiller.engine.dto.PenaltyItem
import bg.taxfiller.engine.rules.CorrectionWindow
import bg.taxfiller.engine.rules.DeadlineCalendar
import bg.taxfiller.engine.rules.DeadlineOccurrence
import bg.taxfiller.engine.rules.DeadlinePack
import bg.taxfiller.engine.rules.PenaltyRange
import bg.taxfiller.engine.rules.RulePacks
import bg.taxfiller.jurisdiction.JurisdictionKey
import org.springframework.stereotype.Service

/**
 * The deadlines of a tax year (AX11) as work-service turns them into records: every rule of the year's
 * `deadlines.yaml` expanded into one deadline per period, with the service keys and entity kinds of the obligations
 * that bring it. Dates are the statutory ones, not moved off weekends or holidays. Stores and reads no user data.
 */
@Service
class DeadlineService(
    private val packs: RulePacks,
) {
    fun deadlines(key: JurisdictionKey): DeadlinesResponse {
        val pack = packs.deadlines(key)
        return DeadlinesResponse(
            taxYear = pack.taxYear,
            currency = pack.currency,
            packVersion = packs.pack(key).version,
            packChecksum = packs.checksum(key),
            nonWorkingDaysApplied = false,
            deadlines = DeadlineCalendar.occurrences(pack).map { itemOf(pack, it) },
            obligations = pack.obligations.map { ObligationItem(it.serviceKey, it.entityKinds, it.deadlines) },
            penalties = pack.penalties.map(::penaltyOf),
            corrections = DeadlineCalendar.correctionWindows(pack).map(::correctionOf),
        )
    }

    private fun itemOf(
        pack: DeadlinePack,
        occurrence: DeadlineOccurrence,
    ): DeadlineItem {
        val rule = occurrence.rule
        return DeadlineItem(
            ruleKey = rule.key,
            title = rule.title,
            serviceKeys = pack.serviceKeysOf(rule.key),
            entityKinds = pack.entityKindsOf(rule.key),
            period = occurrence.period,
            due = occurrence.due,
            legalRef = rule.legalRef,
            penalty = rule.penalty,
            verify = rule.verify,
        )
    }

    private fun correctionOf(w: CorrectionWindow): CorrectionItem =
        CorrectionItem(
            returnRule = w.correction.returnRule,
            period = w.period,
            filingDeadline = w.filingDeadline,
            correctionLimit = w.correctionLimit,
            legalRef = w.correction.legalRef,
            verify = w.correction.verify,
        )

    private fun penaltyOf(p: PenaltyRange): PenaltyItem =
        PenaltyItem(
            key = p.key,
            legalRef = p.legalRef,
            min = p.min,
            max = p.max,
            repeatMax = p.repeatMax,
            convertedFrom = p.convertedFrom?.let { ConvertedAmounts(it.currency, it.min, it.max, it.repeatMax) },
            interest = p.interest,
            verify = p.verify,
        )
}
