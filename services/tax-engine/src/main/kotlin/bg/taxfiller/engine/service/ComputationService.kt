package bg.taxfiller.engine.service

import bg.taxfiller.engine.dto.MissingResponse
import bg.taxfiller.engine.dto.ValidationResponse
import bg.taxfiller.engine.mapper.NeutralMapper
import bg.taxfiller.engine.model.CaseInput
import bg.taxfiller.engine.model.Missing
import bg.taxfiller.engine.model.MissingKind
import bg.taxfiller.engine.rules.Adapters
import bg.taxfiller.engine.rules.RulePacks
import bg.taxfiller.jurisdiction.CalculationInput
import bg.taxfiller.jurisdiction.CalculationResult
import bg.taxfiller.jurisdiction.CaseDocumentItem
import bg.taxfiller.jurisdiction.Computation
import bg.taxfiller.jurisdiction.JurisdictionKey
import bg.taxfiller.jurisdiction.LocalText
import org.springframework.stereotype.Service

/**
 * Compute, validate and completeness check of a case. Keeps only the answers that still apply
 * (a changed answer retires what hung on it), hands them to the jurisdiction's calculator (a country adapter, through
 * [Adapters]), and adds what only the rule pack knows: unanswered questions and missing documents. Nothing is stored
 * or logged. The jurisdiction comes from the path (`/v1/{country}/{year}/...`, CY05).
 */
@Service
class ComputationService(
    private val adapters: Adapters,
    private val packs: RulePacks,
) {
    /** The adapter's full result of [input]; the response body is its `document`, the same JSON as before CY04. */
    fun compute(
        key: JurisdictionKey,
        input: CaseInput,
    ): Computation = calculate(key, input.toCalculationInput()).computation

    fun validate(
        key: JurisdictionKey,
        input: CaseInput,
    ): ValidationResponse {
        val c = calculate(key, input.toCalculationInput()).computation
        return ValidationResponse(c.currency.currencyCode, c.issues.map(NeutralMapper::issue))
    }

    fun missing(
        key: JurisdictionKey,
        input: CaseInput,
    ): MissingResponse {
        val calculation = calculate(key, input.toCalculationInput())
        val interview = packs.interview(key)
        val effective = interview.effective(input.answers)
        val questions =
            interview.unanswered(input.answers).map {
                Missing(
                    MissingKind.QUESTION,
                    it.key,
                    corePrefixed(NO_ANSWER, it.text),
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
                    corePrefixed(DOCUMENT_MISSING, it.title),
                    it.because.map { q -> "answer:$q" },
                )
            }

    /**
     * [text] in each of its languages after the engine's own wording in that language ([wording]); a language the
     * engine has no wording for takes the English one. Known gap: this wording belongs in the pack's messages
     * (jurisdictions/README.md, "Adding a country: known gaps").
     */
    private fun corePrefixed(
        wording: Map<String, String>,
        text: LocalText,
    ): LocalText =
        LocalText(
            text.byLanguage.mapValues { (language, value) -> (wording[language] ?: wording.getValue(LocalText.DEFAULT_FALLBACK)) + value },
        )

    private fun CaseInput.toCalculationInput(): CalculationInput =
        CalculationInput(packVersion, answers, items.map { CaseDocumentItem(it.id, it.docType, it.source, it.fields) }, details)
}

/** The engine's own wording before a question's text in `/missing`, per language. */
private val NO_ANSWER = mapOf("bg" to "Няма отговор на въпроса: ", "en" to "No answer to the question: ")

/** The engine's own wording before a document's title in `/missing`, per language. */
private val DOCUMENT_MISSING = mapOf("bg" to "Липсва документ: ", "en" to "A document is missing: ")
