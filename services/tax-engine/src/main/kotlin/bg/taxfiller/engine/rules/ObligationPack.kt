package bg.taxfiller.engine.rules

import bg.taxfiller.jurisdiction.JurisdictionKey
import bg.taxfiller.jurisdiction.LocalText
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.module.kotlin.registerKotlinModule

/**
 * `rulepacks/<country>/<year>/obligations.yaml` (TX03): the short profile of a person and what follows from it. Optional per
 * pack: one without the file answers 404 `obligations_not_defined`. [ObligationChecks] checks it against the same pack's
 * `deadlines.yaml` and `documents.yaml` when loaded; [ObligationEvaluator] applies it to answers.
 */
data class ObligationPack(
    val questions: List<ProfileQuestion>,
    val groups: List<AnswerGroup> = emptyList(),
    val kinds: List<PayerKind> = emptyList(),
    val unsupported: ObligationSupport,
    val annualReturn: AnnualReturnTexts,
    val obligations: List<PersonObligation>,
    val hints: List<ObligationHint> = emptyList(),
    val documents: Map<String, LocalText> = emptyMap(),
    val amounts: List<ObligationAmount> = emptyList(),
) {
    /** The question named [key], or null. */
    fun question(key: String): ProfileQuestion? = questions.firstOrNull { it.key == key }

    /** Every text with its path, for the plain-text and language checks. */
    fun texts(): List<Pair<String, LocalText>> =
        questions.flatMap { q ->
            listOfNotNull("questions.${q.key}.text" to q.text, q.help?.let { "questions.${q.key}.help" to it }) +
                q.options.map { "questions.${q.key}.options.${it.value}" to it.label }
        } +
            listOfNotNull(unsupported.note).map { "unsupported" to it } +
            listOf(annualReturn.required, annualReturn.undecided, annualReturn.notFound).map { "annualReturn" to it } +
            obligations.flatMap { o ->
                listOfNotNull(
                    "obligations.${o.key}.title" to o.title,
                    o.note?.let { "obligations.${o.key}.note" to it },
                    o.support?.note?.let { "obligations.${o.key}.support" to it },
                ) + o.because.map { "obligations.${o.key}.because" to it.text }
            } +
            hints.map { "hints.${it.key}" to it.text } +
            documents.map { (key, title) -> "documents.$key" to title } +
            amounts.map { "amounts.${it.key}" to it.title }

    companion object {
        const val FILE = "obligations.yaml"
        const val YES_NO = "yes_no"
        const val CHOICE = "choice"
        const val MULTI_CHOICE = "multi_choice"
        const val DATE = "date"
        private val mapper = ObjectMapper().registerKotlinModule().registerModule(LocalTextJson.module)

        /** Whether the pack has an `obligations.yaml`. */
        fun exists(key: JurisdictionKey): Boolean = ObligationPack::class.java.getResource(key.file(FILE)) != null

        /** Reads `obligations.yaml` of [key]; the caller checks it with [ObligationChecks]. */
        fun load(key: JurisdictionKey): ObligationPack {
            val stream =
                ObligationPack::class.java.getResourceAsStream(key.file(FILE))
                    ?: throw IllegalArgumentException("no $FILE for $key")
            return parse(stream.use { it.reader(Charsets.UTF_8).readText() })
        }

        /** Builds a pack from YAML text (also used by tests with a deliberately bad file). */
        fun parse(yaml: String): ObligationPack {
            val tree: Any =
                org.yaml.snakeyaml
                    .Yaml()
                    .load(yaml)
            return mapper.convertValue(tree, ObligationPack::class.java)
        }
    }
}
