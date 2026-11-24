package bg.taxfiller.engine.service

import bg.taxfiller.engine.RulePacks
import bg.taxfiller.engine.Text
import bg.taxfiller.engine.dto.MissingResponse
import bg.taxfiller.engine.dto.ValidationResponse
import bg.taxfiller.engine.model.CaseInput
import bg.taxfiller.engine.model.Computation
import bg.taxfiller.engine.model.Missing
import bg.taxfiller.engine.model.MissingKind
import bg.taxfiller.engine.rules.Calculation
import bg.taxfiller.engine.rules.CalculatorRegistry
import org.springframework.stereotype.Service

/**
 * Compute, validate and completeness check of a case. Keeps only the answers that still apply
 * (a changed answer retires what hung on it), hands them to the year's calculator, and adds what
 * only the rule pack knows: unanswered questions and missing documents. Nothing is stored or logged.
 */
@Service
class ComputationService(
    private val calculators: CalculatorRegistry,
    private val packs: RulePacks,
) {
    fun compute(
        year: Int,
        input: CaseInput,
    ): Computation = calculate(year, input).computation.copy(packChecksum = packs.checksum(year))

    fun validate(
        year: Int,
        input: CaseInput,
    ): ValidationResponse {
        val c = calculate(year, input).computation
        return ValidationResponse(c.currency, c.issues)
    }

    fun missing(
        year: Int,
        input: CaseInput,
    ): MissingResponse {
        val calculation = calculate(year, input)
        val effective = packs.interview(year).effective(input.answers)
        val questions =
            packs.interview(year).unanswered(input.answers).map {
                Missing(
                    MissingKind.QUESTION,
                    it.key,
                    Text("Няма отговор на въпроса: ${it.text.bg}", "No answer to the question: ${it.text.en}"),
                    listOf("answer:${it.key}"),
                )
            }
        val documents = missingDocuments(year, input, effective)
        return MissingResponse(calculation.computation.currency, questions + documents + calculation.missingDetails)
    }

    private fun calculate(
        year: Int,
        input: CaseInput,
    ): Calculation {
        val calculator = calculators.forYear(year)
        val effective = packs.interview(year).effective(input.answers)
        return calculator.calculate(input.copy(answers = effective))
    }

    private fun missingDocuments(
        year: Int,
        input: CaseInput,
        effective: Map<String, Any?>,
    ): List<Missing> =
        packs
            .documents(year)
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
}
