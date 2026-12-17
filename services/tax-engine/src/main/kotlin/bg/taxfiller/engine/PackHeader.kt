package bg.taxfiller.engine

import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.module.kotlin.registerKotlinModule
import java.time.LocalDate

/** The country adapter a pack needs: its id and the adapter versions it works with (`bg`, `^1`). */
data class AdapterRange(
    val id: String,
    val range: String,
) {
    init {
        require(ID.matches(id)) { "adapter id must be lower-case letters: '$id'" }
        require(RANGE.matches(range)) { "adapter range must look like ^1, ^1.2 or 1.x: '$range'" }
    }

    override fun toString(): String = "$id@$range"

    private companion object {
        val ID = Regex("[a-z]{2,16}")
        val RANGE = Regex("\\^?\\d+(\\.(\\d+|x))?(\\.(\\d+|x))?")
    }
}

/**
 * The header of a rule pack (`pack.yaml`, CY02): who the pack is for and what it needs. `version` and `currency`
 * repeat what `questions.yaml` says (that file stays the one the client reads) and must agree with it; `deadline` is
 * the filing deadline of the annual return; `extends` names the pack this one builds on (CY08 flattens it at build
 * time, so the runtime never resolves it). Checked when loaded and again against the pack at start.
 */
data class PackHeader(
    val country: String,
    val year: Int,
    val version: String,
    val currency: String,
    val languages: List<String>,
    val deadline: String,
    val adapter: AdapterRange,
    val extends: String? = null,
) {
    /** [deadline] as a date. */
    val deadlineDate: LocalDate get() = LocalDate.parse(deadline)

    init {
        require(Regex("[A-Z]{2}").matches(country)) { "pack.yaml: country must be ISO 3166-1 alpha-2: '$country'" }
        require(Regex("[A-Z]{3}").matches(currency)) { "pack.yaml: currency must be ISO 4217: '$currency'" }
        require(languages.isNotEmpty()) { "pack.yaml: languages must list at least one language" }
        require(languages.all { Regex("[a-z]{2}").matches(it) }) { "pack.yaml: languages are ISO 639-1 codes: $languages" }
        require(languages.toSet().size == languages.size) { "pack.yaml: a language is listed twice: $languages" }
        require(version.startsWith("$year.")) { "pack.yaml: version $version does not start with the year $year" }
        val due = runCatching { LocalDate.parse(deadline) }.getOrNull()
        require(due != null) { "pack.yaml: deadline must be an ISO date (quoted): '$deadline'" }
        require(due.year > year) { "pack.yaml: the deadline $deadline is not after the tax year $year" }
        extends?.let { requireExtends(it) }
    }

    private fun requireExtends(parent: String) {
        val match = Regex("([A-Z]{2})/(\\d{4})").matchEntire(parent)
        require(match != null) { "pack.yaml: extends must name a pack as <country>/<year>: '$parent'" }
        require(match.groupValues[1] == country) { "pack.yaml: a pack extends a pack of its own country, not $parent" }
        require(match.groupValues[2].toInt() < year) { "pack.yaml: a pack extends an earlier year, not $parent" }
    }

    /** Fails unless this header belongs in the folder of [key] and agrees with the pack's `questions.yaml`. */
    fun requireMatches(
        key: PackKey,
        pack: RulePack,
    ) {
        require(country == key.country && year == key.year) { "pack.yaml in $key says $country/$year" }
        require(pack.taxYear == year) { "questions.yaml of $key says tax year ${pack.taxYear}" }
        require(pack.version == version) { "pack.yaml of $key says version $version, questions.yaml ${pack.version}" }
        require(pack.currency == currency) { "pack.yaml of $key says currency $currency, questions.yaml ${pack.currency}" }
    }

    companion object {
        const val FILE = "pack.yaml"
        private val mapper = ObjectMapper().registerKotlinModule()

        /** Whether the pack folder of [key] has a header. */
        fun exists(key: PackKey): Boolean = PackHeader::class.java.getResource(key.file(FILE)) != null

        /** Reads and checks `rulepacks/<country>/<year>/pack.yaml`; fails with the reason when anything is wrong. */
        fun load(key: PackKey): PackHeader {
            val stream =
                PackHeader::class.java.getResourceAsStream(key.file(FILE))
                    ?: throw IllegalArgumentException("no pack.yaml for $key")
            return parse(stream.use { it.reader(Charsets.UTF_8).readText() })
        }

        /** Builds a checked header from YAML text (also used by tests with a deliberately bad file). */
        fun parse(yaml: String): PackHeader {
            val tree: Any =
                org.yaml.snakeyaml
                    .Yaml()
                    .load(yaml)
            return try {
                mapper.convertValue(tree, PackHeader::class.java)
            } catch (e: IllegalArgumentException) {
                // Jackson wraps the check that failed in init; keep its message as the reason
                throw IllegalArgumentException(generateSequence<Throwable>(e) { it.cause }.last().message ?: "bad pack.yaml", e)
            }
        }
    }
}
