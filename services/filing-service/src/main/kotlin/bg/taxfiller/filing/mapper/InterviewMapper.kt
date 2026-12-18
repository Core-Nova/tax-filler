package bg.taxfiller.filing.mapper

import bg.taxfiller.filing.dto.CaseResponse
import bg.taxfiller.filing.dto.InterviewResponse
import bg.taxfiller.filing.dto.StoredAnswersResponse
import bg.taxfiller.filing.model.InterviewStep
import bg.taxfiller.filing.model.TaxCase

/** Interview steps and stored answers to their wire shapes. */
object InterviewMapper {
    fun toResponse(step: InterviewStep) = InterviewResponse(CaseResponse.of(step.case), step.step, step.currentValue, step.answers)

    fun toResponse(
        case: TaxCase,
        answers: Map<String, Any?>,
    ) = StoredAnswersResponse(CaseResponse.of(case), answers)
}
