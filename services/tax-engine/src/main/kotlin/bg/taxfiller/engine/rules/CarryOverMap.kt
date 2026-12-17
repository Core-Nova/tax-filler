package bg.taxfiller.engine.rules

import bg.taxfiller.engine.RulePack
import bg.taxfiller.engine.file
import bg.taxfiller.jurisdiction.JurisdictionKey
import org.yaml.snakeyaml.Yaml

/** How an answer is carried into the new year. Only safe transforms exist: [COPY] takes the value as it is. */
enum class CarryOverTransform(
    val id: String,
) {
    COPY("copy"),
    ;

    companion object {
        fun of(id: String): CarryOverTransform =
            entries.firstOrNull { it.id == id } ?: throw IllegalArgumentException("carryover.yaml: unknown transform '$id' (only copy)")
    }
}

/**
 * One answer of the year before: the question [from] of last year's pack prefills [to] of this year's ([to] null: the
 * pack says it is not carried, written down so a review sees the choice).
 */
data class CarryOverRule(
    val from: String,
    val to: String?,
    val transform: CarryOverTransform = CarryOverTransform.COPY,
)

/**
 * `rulepacks/<country>/<year>/carryover.yaml` (CY08): which answers of the return for [from] (the same country, the
 * year before) may prefill this year's. Never inherited through `extends` (it maps the year before into this one).
 * Checked when built: `from` is the year before, every target is a question of this year's pack and is the target of one
 * rule only, transforms come from a closed set. An answer whose key is not listed is not carried.
 */
data class CarryOverMap(
    val from: JurisdictionKey,
    val rules: List<CarryOverRule>,
) {
    private val byFrom = rules.associateBy { it.from }

    /** The rule of last year's question [key], or null when the map does not list it. */
    fun rule(key: String): CarryOverRule? = byFrom[key]

    companion object {
        const val FILE = "carryover.yaml"
        private val KEY = Regex("[A-Za-z0-9_]{1,40}")
        private val PACK = Regex("([A-Z]{2})/(\\d{4})")
        private val RULE_FIELDS = setOf("to", "transform")

        /** Whether the pack of [key] has a carry-over map. */
        fun exists(key: JurisdictionKey): Boolean = CarryOverMap::class.java.getResource(key.file(FILE)) != null

        /** Reads and checks the map of [key] against its questions; fails with the reason when anything is wrong. */
        fun load(
            key: JurisdictionKey,
            questions: RulePack,
        ): CarryOverMap {
            val stream = CarryOverMap::class.java.getResourceAsStream(key.file(FILE)) ?: throw IllegalArgumentException("no $FILE for $key")
            return parse(stream.use { it.reader(Charsets.UTF_8).readText() }, key, questions)
        }

        /** Builds a checked map from YAML text for the pack [key] with the questions [questions]. */
        fun parse(
            yaml: String,
            key: JurisdictionKey,
            questions: RulePack,
        ): CarryOverMap {
            val tree = Yaml().load<Any?>(yaml) as? Map<*, *> ?: throw IllegalArgumentException("$FILE: not a map")
            require(tree.keys.all { it == "from" || it == "answers" }) { "$FILE: only from and answers are allowed, not ${tree.keys}" }
            val from = previousYear(tree["from"]?.toString(), key)
            val answers = tree["answers"] as? Map<*, *> ?: throw IllegalArgumentException("$FILE: answers must be a map")
            val rules = answers.map { (source, target) -> rule(source.toString(), target) }
            rules.mapNotNull { it.to }.groupingBy { it }.eachCount().filterValues { it > 1 }.keys.firstOrNull()?.let {
                throw IllegalArgumentException("$FILE: $it is the target of two answers")
            }
            rules.mapNotNull { it.to }.firstOrNull { questions.question(it) == null }?.let {
                throw IllegalArgumentException("$FILE: $it is not a question of $key")
            }
            return CarryOverMap(from, rules)
        }

        private fun previousYear(
            text: String?,
            key: JurisdictionKey,
        ): JurisdictionKey {
            val match =
                text?.let { PACK.matchEntire(it) } ?: throw IllegalArgumentException("$FILE: from must name a pack as <country>/<year>")
            val from = JurisdictionKey.of(match.groupValues[1], match.groupValues[2].toInt())
            require(from.country == key.country && from.taxYear == key.taxYear - 1) {
                "$FILE of $key: from must be ${key.country.value}/${key.taxYear - 1}, not $text"
            }
            return from
        }

        private fun rule(
            source: String,
            target: Any?,
        ): CarryOverRule {
            require(KEY.matches(source)) { "$FILE: '$source' is not a question key" }
            return when (target) {
                null -> CarryOverRule(source, null)
                is String -> CarryOverRule(source, questionKey(target))
                is Map<*, *> -> {
                    require(target.keys.all { it in RULE_FIELDS }) { "$FILE: $source may have only to and transform" }
                    val to = target["to"] as? String ?: throw IllegalArgumentException("$FILE: $source has no to")
                    CarryOverRule(source, questionKey(to), CarryOverTransform.of(target["transform"]?.toString() ?: "copy"))
                }
                else -> throw IllegalArgumentException("$FILE: $source must map to a key, null or { to, transform }")
            }
        }

        private fun questionKey(text: String): String = text.also { require(KEY.matches(it)) { "$FILE: '$it' is not a question key" } }
    }
}
