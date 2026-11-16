package bg.taxfiller.flags.registry

import bg.taxfiller.flags.model.FlagDefinition
import bg.taxfiller.flags.model.FlagType
import org.yaml.snakeyaml.LoaderOptions
import org.yaml.snakeyaml.Yaml
import org.yaml.snakeyaml.constructor.SafeConstructor
import java.time.LocalDate
import java.time.format.DateTimeParseException

/** The registry file is malformed; the message lists every problem found. */
class InvalidRegistryException(
    problems: List<String>,
) : IllegalArgumentException(problems.joinToString("; "))

/** The flags in flags/registry.yaml: what exists and what each defaults to. Immutable once read. */
class FlagRegistry private constructor(
    val definitions: List<FlagDefinition>,
) {
    private val byKey = definitions.associateBy { it.key }

    fun find(key: String): FlagDefinition? = byKey[key]

    /** Flags whose removal date is before [today]; the clock is passed in so tests control it. */
    fun expired(today: LocalDate): List<FlagDefinition> = definitions.filter { it.removeBy.isBefore(today) }

    companion object {
        private const val RESOURCE = "flags/registry.yaml"

        /** The registry packed into this library's jar. */
        fun fromClasspath(): FlagRegistry {
            val stream =
                FlagRegistry::class.java.classLoader.getResourceAsStream(RESOURCE)
                    ?: throw InvalidRegistryException(listOf("$RESOURCE is not on the classpath"))
            return stream.use { parse(it.readBytes().toString(Charsets.UTF_8)) }
        }

        fun parse(yaml: String): FlagRegistry {
            val root = Yaml(SafeConstructor(LoaderOptions())).load<Any?>(yaml)
            val flags = (root as? Map<*, *>)?.get("flags") as? Map<*, *>
            if (flags == null) throw InvalidRegistryException(listOf("registry needs a top-level flags mapping"))
            val problems = mutableListOf<String>()
            val definitions = flags.entries.mapNotNull { (key, body) -> FlagDefinitionParser.parse(key.toString(), body, problems) }
            if (problems.isNotEmpty()) throw InvalidRegistryException(problems)
            return FlagRegistry(definitions)
        }
    }
}

/** Reads and validates one registry entry; the rules are the same as scripts/check-flags.mjs. */
internal object FlagDefinitionParser {
    private val KEY = Regex("^[a-z][a-z0-9_]*\\.[a-z][a-z0-9_]*$")
    private val FIELDS = setOf("description", "owner", "type", "default", "client", "removeBy", "variants")

    fun parse(
        key: String,
        body: Any?,
        problems: MutableList<String>,
    ): FlagDefinition? {
        val before = problems.size
        val fields = (body as? Map<*, *>)
        if (!KEY.matches(key)) problems += "$key: key must be area.behaviour in lower case"
        if (fields == null) {
            problems += "$key: definition must be a mapping"
            return null
        }
        fields.keys.filter { it !in FIELDS }.forEach { problems += "$key: unknown field $it" }
        val type = FlagType.fromCode(fields["type"].toString())
        if (type == null) problems += "$key: type must be boolean or variant"
        val variants = (fields["variants"] as? List<*>)?.filterIsInstance<String>().orEmpty()
        val removeBy = date(fields["removeBy"])
        if (removeBy == null) problems += "$key: removeBy must be a quoted ISO date (YYYY-MM-DD)"
        val client = fields["client"] as? Boolean
        if (client == null) problems += "$key: client must be true or false"
        val description = text(key, fields, "description", problems)
        val owner = text(key, fields, "owner", problems)
        val default = fields["default"]
        if (type != null) problems += typeProblems(key, type, default, fields["variants"], variants)
        if (problems.size > before) return null
        return FlagDefinition(key, description!!, owner!!, type!!, default!!, client!!, removeBy!!, variants)
    }

    private fun text(
        key: String,
        fields: Map<*, *>,
        name: String,
        problems: MutableList<String>,
    ): String? {
        val value = (fields[name] as? String)?.takeIf { it.isNotBlank() }
        if (value == null) problems += "$key: $name is required"
        return value
    }

    private fun typeProblems(
        key: String,
        type: FlagType,
        default: Any?,
        rawVariants: Any?,
        variants: List<String>,
    ): List<String> =
        when (type) {
            FlagType.BOOLEAN ->
                if (default !is Boolean ||
                    rawVariants != null
                ) {
                    listOf("$key: a boolean flag has a boolean default and no variants")
                } else {
                    emptyList()
                }
            FlagType.VARIANT ->
                when {
                    variants.isEmpty() -> listOf("$key: a variant flag lists its variants")
                    default !in variants -> listOf("$key: default must be one of the variants")
                    else -> emptyList()
                }
        }

    private fun date(value: Any?): LocalDate? =
        try {
            (value as? String)?.let(LocalDate::parse)
        } catch (_: DateTimeParseException) {
            null
        }
}
