package bg.taxfiller.engine.service

import bg.taxfiller.engine.dto.NextRequest
import bg.taxfiller.engine.dto.RulePackResponse
import bg.taxfiller.engine.dto.ValidateRequest
import bg.taxfiller.engine.dto.ValidateResponse
import bg.taxfiller.engine.rules.InterviewStep
import bg.taxfiller.engine.rules.RulePacks
import bg.taxfiller.engine.rules.Validation
import bg.taxfiller.jurisdiction.JurisdictionKey
import org.springframework.stereotype.Service

/**
 * The interview of a jurisdiction's pack (what to ask next, whether an answer is valid) and the pack's questions as
 * served. Stateless: every call carries the answers it needs; the rules module does the work.
 */
@Service
class InterviewService(
    private val packs: RulePacks,
) {
    fun next(
        key: JurisdictionKey,
        body: NextRequest,
    ): InterviewStep = packs.interview(key).next(body.answers, body.at, body.view)

    fun validate(
        key: JurisdictionKey,
        body: ValidateRequest,
    ): ValidateResponse =
        when (val v = packs.interview(key).validate(body.key, body.value)) {
            Validation.Ok -> ValidateResponse(true)
            is Validation.Invalid -> ValidateResponse(false, v.code)
        }

    fun questions(key: JurisdictionKey): RulePackResponse = RulePackResponse(packs.pack(key), packs.checksum(key))
}
