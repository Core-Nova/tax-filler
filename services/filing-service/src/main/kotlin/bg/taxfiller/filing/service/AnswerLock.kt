package bg.taxfiller.filing.service

import bg.taxfiller.filing.model.AnswerLockReason
import bg.taxfiller.filing.model.CaseStatus
import bg.taxfiller.filing.model.FeatureFlags
import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.security.Principal
import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service

/**
 * The answer lock of a firm's client's case (AF57, flag `portal.questionnaire`): once the firm sent the return to her for
 * approval, her own answer writes are refused (409 `answers_locked` with `reason` `sent_for_approval`, `approved` or
 * `filed`) instead of silently sending the return back. The firm's send-back to `in_progress` reopens it. A delegate (the
 * firm working on it) is not locked here: the status machine and the data lock decide for them, as for any case.
 */
@Service
class AnswerLock(
    private val flags: FeatureFlags,
) {
    /** Why [case]'s answers are locked now; null when they are open, the case is not a firm's, or the flag is off. */
    fun reasonFor(case: TaxCase): AnswerLockReason? {
        if (!case.isFirmClient || !flags.enabled(FeatureFlags.QUESTIONNAIRE, case.taxpayerId.toString())) return null
        return AnswerLockReason.of(CaseStatus.fromWire(case.status))
    }

    /** Refuses an answer write by the owner (not a delegate) while [case] is locked. */
    fun checkOwnerWrite(
        case: TaxCase,
        principal: Principal,
    ) {
        if (principal.isDelegated) return
        val reason = reasonFor(case) ?: return
        throw locked(reason)
    }

    companion object {
        fun locked(reason: AnswerLockReason) =
            ProblemException(
                HttpStatus.CONFLICT,
                "answers_locked",
                "Your answers are with the firm and can no longer be changed here",
                extensions = mapOf("reason" to reason.wire),
            )
    }
}
