package bg.taxfiller.engine.rules

import bg.taxfiller.jurisdiction.DataCategory
import bg.taxfiller.jurisdiction.JurisdictionKey
import bg.taxfiller.jurisdiction.LocalText
import com.fasterxml.jackson.annotation.JsonInclude
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.module.kotlin.registerKotlinModule
import java.math.BigDecimal

data class Option(
    val value: String,
    val label: LocalText,
    /** Picking this option clears the others on a multi-choice question ("None of these"). */
    val exclusive: Boolean = false,
)

enum class QuestionType {
    SINGLE,
    MULTI,
    MONEY,
    NUMBER,
    PERCENT,
    COUNTRY,

    /** Open answer in the user's own words. */
    TEXT,

    /** A calendar date, sent as YYYY-MM-DD. */
    DATE,
}

/**
 * Version of the question format the client receives. Raise it only for a change an older app
 * cannot ignore; adding a question type is not such a change, because the app falls back to a
 * plain text field for any type it does not know.
 */
const val QUESTION_SCHEMA_VERSION = 1

/**
 * One question, as data. Adding or rewording a question changes the rule pack, never the
 * services or the app: the app draws whatever arrives.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class Question(
    val key: String,
    val block: String,
    val type: QuestionType,
    val text: LocalText,
    val help: LocalText? = null,
    val options: List<Option> = emptyList(),
    /** Asked only when this holds; always asked when absent. */
    val `when`: JsonNode? = null,
    val min: BigDecimal? = null,
    val max: BigDecimal? = null,
    /** For TEXT: the longest answer accepted. */
    val maxLength: Int? = null,
    /** Hint shown inside an empty field, such as an example answer. */
    val placeholder: LocalText? = null,
    /** The guide's own line above the question ("Mara says"); the app shows nothing when absent. */
    val guide: LocalText? = null,
    /**
     * V35: the answer is a category of personal data with its own rule, one of [DataCategory] (`health`: special-category
     * data, stored and used only with the person's consent). Absent: an ordinary answer.
     */
    val dataCategory: String? = null,
    /**
     * V35: with [dataCategory], the answers that say "none" and so hold no data of the category (a person without the
     * consent answers them). Option values for SINGLE and MULTI, numbers for MONEY, NUMBER and PERCENT, written in the
     * pack: the type alone does not say which option means "none". Absent: every answer is data of the category.
     */
    val noneValues: List<String>? = null,
)

data class Block(
    val key: String,
    val title: LocalText,
    /** The guide's intro line for the block, shown when the block starts or is finished. */
    val guide: LocalText? = null,
)

/** An end-of-interview screen, as data: shown when its `when` holds and no question is left. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class Outcome(
    val key: String,
    /** Evaluated against the effective answers; same condition language as questions. */
    val `when`: JsonNode,
    /** True: a return is needed and the text says why; false: no return is needed. */
    val needsReturn: Boolean,
    /** Why the interview stops here; one of [OUTCOME_REASONS]. The client draws a screen per reason. */
    val reason: String,
    val title: LocalText,
    val text: LocalText,
    /** The rule is marked [verify]: the app adds "this is not legal advice". */
    val verify: Boolean? = null,
)

/**
 * The closed set of outcome reasons (contracts/questions/README.md "Outcome"):
 * `noReturn` the person need not file; `notCovered` the situation is outside what the product supports;
 * `handoff` supported only with an accountant.
 */
val OUTCOME_REASONS = setOf("noReturn", "notCovered", "handoff")

// yesNo and yesNoUnsure are YAML anchors for shared option lists, not data
@com.fasterxml.jackson.annotation.JsonIgnoreProperties("yesNo", "yesNoUnsure")
data class RulePack(
    val taxYear: Int,
    val version: String,
    val currency: String,
    val blocks: List<Block>,
    val questions: List<Question>,
    val outcomes: List<Outcome> = emptyList(),
) {
    private val byKey = questions.associateBy { it.key }

    fun question(key: String): Question? = byKey[key]

    init {
        require(byKey.size == questions.size) { "duplicate question keys in rule pack $taxYear" }
        val blockKeys = blocks.map { it.key }.toSet()
        questions.forEach { q ->
            require(q.block in blockKeys) { "question ${q.key} names unknown block ${q.block}" }
            if (q.type == QuestionType.SINGLE || q.type == QuestionType.MULTI) {
                require(q.options.size >= 2) { "question ${q.key} needs at least two options" }
                require(
                    q.options
                        .map { it.value }
                        .toSet()
                        .size == q.options.size,
                ) { "duplicate options in ${q.key}" }
            } else {
                require(q.options.isEmpty()) { "question ${q.key} of type ${q.type} cannot have options" }
            }
            checkDataCategory(q)
            q.`when`?.let {
                Conditions.referencedKeys(it).forEach { ref ->
                    require(ref in byKey) { "${q.key} depends on unknown question $ref" }
                }
            }
        }
        require(outcomes.map { it.key }.toSet().size == outcomes.size) { "duplicate outcome keys in rule pack $taxYear" }
        outcomes.forEach { o ->
            require(o.reason in OUTCOME_REASONS) { "outcome ${o.key} has unknown reason ${o.reason}" }
            // "noReturn" says nothing is to be filed, every other reason says a return is needed
            val consistent = (o.reason == "noReturn") != o.needsReturn
            require(consistent) { "outcome ${o.key}: reason ${o.reason} does not fit needsReturn=${o.needsReturn}" }
            Conditions.referencedKeys(o.`when`).forEach { ref ->
                require(ref in byKey) { "outcome ${o.key} depends on unknown question $ref" }
            }
        }
        // a question may only depend on questions that come before it
        val seen = mutableSetOf<String>()
        questions.forEach { q ->
            q.`when`?.let {
                Conditions.referencedKeys(it).forEach { ref ->
                    require(ref in seen) { "${q.key} depends on later question $ref" }
                }
            }
            seen += q.key
        }
    }

    /** V35: a known category, and none values only with one, each a possible answer of the question. */
    private fun checkDataCategory(q: Question) {
        q.dataCategory?.let { id ->
            require(DataCategory.entries.any { it.id == id }) { "question ${q.key} names unknown data category $id" }
        }
        val none = q.noneValues ?: return
        require(q.dataCategory != null) { "question ${q.key}: noneValues go with dataCategory" }
        val choices = q.options.map { it.value }.toSet()
        none.forEach { value ->
            val fits =
                when (q.type) {
                    QuestionType.SINGLE, QuestionType.MULTI -> value in choices
                    QuestionType.MONEY, QuestionType.NUMBER, QuestionType.PERCENT -> value.toBigDecimalOrNull() != null
                    else -> true
                }
            require(fits) { "question ${q.key}: none value $value is not a possible answer" }
        }
    }

    companion object {
        private val mapper = ObjectMapper().registerKotlinModule().registerModule(LocalTextJson.module)

        /** The current (latest) pack of a country and tax year. */
        fun load(key: JurisdictionKey): RulePack {
            val stream =
                RulePack::class.java.getResourceAsStream(key.file("questions.yaml"))
                    ?: throw IllegalArgumentException("no rule pack for $key")
            return parse(stream)
        }

        /** Reads one pack file. SnakeYAML expands the shared option lists (anchors); Jackson then builds the typed model. */
        fun parse(stream: java.io.InputStream): RulePack {
            val tree: Any =
                stream.use {
                    org.yaml.snakeyaml
                        .Yaml()
                        .load(it.reader(Charsets.UTF_8))
                }
            return mapper.convertValue(tree, RulePack::class.java)
        }
    }
}

/**
 * Tiny condition language for "ask this when". A condition is one of:
 * `{eq: [key, value]}`, `{in: [key, [values]]}`, `{includes: [key, value]}` (multi-choice answer
 * contains the value; a stored single option equals it), `{answered: key}`, `{not: cond}`, `{all: [conds]}`, `{any: [conds]}`.
 * An unanswered question never satisfies eq, in or includes.
 */
object Conditions {
    fun holds(
        cond: JsonNode,
        answers: Map<String, Any?>,
    ): Boolean {
        require(cond.isObject && cond.size() == 1) { "a condition has exactly one operator: $cond" }
        val (op, arg) = cond.properties().first().let { it.key to it.value }
        return when (op) {
            "eq" -> answers[arg[0].asText()]?.toString() == arg[1].asText()
            "in" -> answers[arg[0].asText()]?.toString()?.let { v -> arg[1].any { it.asText() == v } } ?: false
            "includes" -> includes(answers[arg[0].asText()], arg[1].asText())
            "answered" -> answers[arg.asText()] != null
            "not" -> !holds(arg, answers)
            "all" -> arg.all { holds(it, answers) }
            "any" -> arg.any { holds(it, answers) }
            else -> throw IllegalArgumentException("unknown condition operator '$op'")
        }
    }

    /** A list answer contains the value; a single stored option (a question that was single choice before) equals it. */
    private fun includes(
        answer: Any?,
        value: String,
    ): Boolean =
        when (answer) {
            is Collection<*> -> answer.any { it?.toString() == value }
            is String -> answer == value
            else -> false
        }

    fun referencedKeys(cond: JsonNode): Set<String> {
        val (op, arg) = cond.properties().first().let { it.key to it.value }
        return when (op) {
            "eq", "in", "includes" -> setOf(arg[0].asText())
            "answered" -> setOf(arg.asText())
            "not" -> referencedKeys(arg)
            "all", "any" -> arg.flatMap { referencedKeys(it) }.toSet()
            else -> throw IllegalArgumentException("unknown condition operator '$op'")
        }
    }
}
