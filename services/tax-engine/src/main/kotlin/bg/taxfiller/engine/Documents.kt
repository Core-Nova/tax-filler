package bg.taxfiller.engine

import bg.taxfiller.jurisdiction.JurisdictionKey
import com.fasterxml.jackson.annotation.JsonInclude
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.module.kotlin.registerKotlinModule

/** How many documents of a type are needed: a fixed number, or taken from an answer. */
data class DocumentCount(
    val from: String,
    val map: Map<String, Int> = emptyMap(),
    val default: Int = 1,
)

data class DocumentRule(
    val docType: String,
    val title: Text,
    val help: Text,
    val `when`: JsonNode? = null,
    val required: JsonNode? = null,
    /** Either a number or a [DocumentCount] object; absent means any number. */
    val count: JsonNode? = null,
    /** True when document-service has a template for this type. */
    val scanned: Boolean = false,
    /** True when the person may add more documents of this type than `count` (several employers, donations). */
    val repeatable: Boolean = false,
    /** The text field whose value names one document of this type in a list ("Employer 1: Acme"). */
    val labelField: String? = null,
    /** Document types that stand in for this one when counting what is missing (an annual certificate for its slips). */
    val satisfiedBy: List<String> = emptyList(),
    /** A type no longer offered: never listed; kept so items confirmed under it keep their fields. */
    val retired: Boolean = false,
)

/** One choice of a `choice` field. */
data class DocumentOption(
    val value: String,
    val label: Text,
)

@JsonInclude(JsonInclude.Include.NON_NULL)
data class DocumentField(
    val key: String,
    val label: Text,
    /** text, money, date, year, eik, egn, iban, checkbox or choice. */
    val type: String,
    val required: Boolean = false,
    /** The allowed values of a `choice` field; null for every other type. */
    val options: List<DocumentOption>? = null,
)

@JsonInclude(JsonInclude.Include.NON_NULL)
data class RequiredDocument(
    val docType: String,
    val required: Boolean,
    val count: Int?,
    val title: Text,
    val help: Text,
    /** Question keys behind the requirement. */
    val because: List<String>,
    /** More documents than `count` may be added. */
    val repeatable: Boolean = false,
    /** The text field that names one document in a list, when the type has one. */
    val labelField: String? = null,
    /** Types that stand in for this one when counting what is missing; null when none. */
    val satisfiedBy: List<String>? = null,
)

data class RequiredDocuments(
    val documents: List<RequiredDocument>,
)

data class DocumentFields(
    val docType: String,
    val scanned: Boolean,
    val fields: List<DocumentField>,
)

/** The documents rule pack of one tax year, checked against that year's questions on load. */
data class DocumentRules(
    val documents: List<DocumentRule>,
    val fields: Map<String, List<DocumentField>>,
) {
    private val byType = documents.associateBy { it.docType }

    fun fieldsOf(docType: String): DocumentFields? = byType[docType]?.let { DocumentFields(docType, it.scanned, fields.getValue(docType)) }

    fun validate(questions: RulePack) {
        require(byType.size == documents.size) { "duplicate document types in the documents rule pack" }
        require(fields.keys == byType.keys) { "fields and documents differ: ${fields.keys.symmetricDifference(byType.keys)}" }
        documents.forEach { d ->
            require(d.title.bg.isNotBlank() && d.title.en.isNotBlank()) { "${d.docType} needs a title in both languages" }
            require(d.help.bg.isNotBlank() && d.help.en.isNotBlank()) { "${d.docType} needs help in both languages" }
            listOfNotNull(d.`when`, d.required).forEach { c ->
                Conditions.referencedKeys(c).forEach { ref ->
                    require(questions.question(ref) != null) { "${d.docType} depends on unknown question $ref" }
                }
            }
            require(!d.retired || (d.`when` == null && d.required == null && !d.scanned)) {
                "${d.docType} is retired: it has no when, no required and no scanner"
            }
            d.satisfiedBy.forEach { other ->
                require(other in byType && other != d.docType && byType.getValue(other).retired.not()) {
                    "${d.docType} is satisfied by unknown or retired type $other"
                }
            }
            d.labelField?.let { f ->
                val field = fields[d.docType]?.firstOrNull { it.key == f }
                require(field != null && field.type == "text") { "${d.docType}: labelField $f must be a text field of the type" }
            }
            d.count?.let { c ->
                require(c.isInt || c.isObject) { "${d.docType}: count is a number or {from, map, default}" }
                if (c.isObject) {
                    val spec = mapper.convertValue(c, DocumentCount::class.java)
                    require(questions.question(spec.from) != null) { "${d.docType} counts from unknown question ${spec.from}" }
                }
            }
        }
        fields.forEach { (type, list) ->
            require(list.isNotEmpty()) { "$type has no fields" }
            require(list.map { it.key }.toSet().size == list.size) { "duplicate field keys in $type" }
            list.forEach { f ->
                require(f.type in FIELD_TYPES) { "$type.${f.key} has unknown type ${f.type}" }
                require(f.label.bg.isNotBlank() && f.label.en.isNotBlank()) { "$type.${f.key} needs a label in both languages" }
                require((f.type == "choice") == (f.options != null)) {
                    "$type.${f.key}: options belong to choice fields only, and a choice field needs them"
                }
                f.options?.let { o ->
                    require(o.isNotEmpty() && o.map { it.value }.toSet().size == o.size) { "$type.${f.key} needs distinct options" }
                    require(o.all { it.label.bg.isNotBlank() && it.label.en.isNotBlank() }) { "$type.${f.key} options need both languages" }
                }
            }
        }
    }

    fun required(answers: Map<String, Any?>): List<RequiredDocument> =
        documents.filterNot { it.retired }.mapNotNull { d ->
            val isRequired = d.required?.let { Conditions.holds(it, answers) } ?: false
            val listed =
                when {
                    d.`when` != null -> Conditions.holds(d.`when`, answers)
                    d.required != null -> isRequired
                    else -> true
                }
            if (!listed) return@mapNotNull null
            val reasons = listOfNotNull(d.`when`, d.required).flatMap { Conditions.referencedKeys(it) }.distinct()
            RequiredDocument(
                d.docType,
                isRequired,
                countOf(d, answers),
                d.title,
                d.help,
                reasons,
                d.repeatable,
                d.labelField,
                d.satisfiedBy.ifEmpty { null },
            )
        }

    private fun countOf(
        d: DocumentRule,
        answers: Map<String, Any?>,
    ): Int? {
        val c = d.count ?: return null
        if (c.isInt) return c.asInt()
        val spec = mapper.convertValue(c, DocumentCount::class.java)
        return spec.map[answers[spec.from]?.toString()] ?: spec.default
    }

    companion object {
        val FIELD_TYPES = setOf("text", "money", "date", "year", "eik", "egn", "iban", "checkbox", "choice")
        private val mapper = ObjectMapper().registerKotlinModule()

        private fun <T> Set<T>.symmetricDifference(other: Set<T>): Set<T> = (this - other) + (other - this)

        fun load(
            key: JurisdictionKey,
            questions: RulePack,
        ): DocumentRules {
            val stream =
                DocumentRules::class.java.getResourceAsStream(key.file("documents.yaml"))
                    ?: throw IllegalArgumentException("no documents rule pack for $key")
            val tree: Any =
                stream.use {
                    org.yaml.snakeyaml
                        .Yaml()
                        .load(it.reader(Charsets.UTF_8))
                }
            return mapper.convertValue(tree, DocumentRules::class.java).also { it.validate(questions) }
        }
    }
}
