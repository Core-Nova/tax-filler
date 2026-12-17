package bg.taxfiller.engine.service

import bg.taxfiller.engine.Adapters
import bg.taxfiller.engine.PackPaths
import bg.taxfiller.engine.RulePacks
import bg.taxfiller.engine.Text
import bg.taxfiller.engine.dto.MissingResponse
import bg.taxfiller.engine.dto.ValidationResponse
import bg.taxfiller.engine.mapper.NeutralMapper
import bg.taxfiller.engine.model.CaseInput
import bg.taxfiller.engine.model.Missing
import bg.taxfiller.engine.model.MissingKind
import bg.taxfiller.jurisdiction.CalculationInput
import bg.taxfiller.jurisdiction.CalculationResult
import bg.taxfiller.jurisdiction.CaseDocumentItem
import bg.taxfiller.jurisdiction.Computation
import bg.taxfiller.jurisdiction.JurisdictionKey
import org.springframework.stereotype.Service

/**
 * Compute, validate and completeness check of a case. Keeps only the answers that still apply
 * (a changed answer retires what hung on it), hands them to the jurisdiction's calculator (a country adapter, through
 * [Adapters]), and adds what only the rule pack knows: unanswered questions and missing documents. Nothing is stored
 * or logged. The year-only API means the default country ([PackPaths.of]).
 */
@Service
class ComputationService(
    private val adapters: Adapters,
    private val packs: RulePacks,
) {
    /** The adapter's full result of [input]; the response body is its `document`, the same JSON as before CY04. */
    fun compute(
        year: Int,
        input: CaseInput,
    ): Computation = calculate(PackPaths.of(year), input.toCalculationInput()).computation

    fun validate(
        year: Int,
        input: CaseInput,
    ): ValidationResponse {
        val c = calculate(PackPaths.of(year), input.toCalculationInput()).computation
        return ValidationResponse(c.currency.currencyCode, c.issues.map(NeutralMapper::issue))
    }

    fun missing(
        year: Int,
        input: CaseInput,
    ): MissingResponse {
        val key = PackPaths.of(year)
        val calculation = calculate(key, input.toCalculationInput())
        val interview = packs.interview(key)
        val effective = interview.effective(input.answers)
        val questions =
            interview.unanswered(input.answers).map {
                Missing(
                    MissingKind.QUESTION,
                    it.key,
                    Text("Няма отговор на въпроса: ${it.text.bg}", "No answer to the question: ${it.text.en}"),
                    listOf("answer:${it.key}"),
                )
            }
        val documents = missingDocuments(key, input, effective)
        val details = calculation.missingDetails.map(NeutralMapper::missing)
        return MissingResponse(calculation.computation.currency.currencyCode, questions + documents + details)
    }

    /** Runs the calculator of [key] on the answers that still apply. */
    fun calculate(
        key: JurisdictionKey,
        input: CalculationInput,
    ): CalculationResult {
        val served = adapters.calculator(key)
        val effective = packs.interview(key).effective(input.answers)
        return served.calculator.calculate(served.pack, input.copy(answers = effective))
    }

    private fun missingDocuments(
        key: JurisdictionKey,
        input: CaseInput,
        effective: Map<String, Any?>,
    ): List<Missing> =
        packs
            .documents(key)
            .required(effective)
            .filter { it.required }
            .filter { doc -> input.items.count { it.docType == doc.docType || it.docType in doc.satisfiedBy.orEmpty() } < (doc.count ?: 1) }
            .map {
                Missing(
                    MissingKind.DOCUMENT,
                    it.docType,
                    Text("Липсва документ: ${it.title.bg}", "A document is missing: ${it.title.en}"),
                    it.because.map { q -> "answer:$q" },
                )
            }

    private fun CaseInput.toCalculationInput(): CalculationInput =
        CalculationInput(packVersion, answers, items.map { CaseDocumentItem(it.id, it.docType, it.source, it.fields) }, details)
}
