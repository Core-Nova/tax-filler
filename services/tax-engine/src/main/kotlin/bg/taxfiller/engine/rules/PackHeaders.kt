package bg.taxfiller.engine.rules

import bg.taxfiller.jurisdiction.AdapterRequirement
import bg.taxfiller.jurisdiction.JurisdictionKey
import bg.taxfiller.jurisdiction.LocalText
import bg.taxfiller.jurisdiction.PackHeader
import bg.taxfiller.jurisdiction.PackScope
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.module.kotlin.registerKotlinModule
import java.time.LocalDate
import java.util.Currency

/**
 * Reads the header of a rule pack (`pack.yaml`, CY02) into libs/jurisdiction's [PackHeader] (CY04: the one header type;
 * this is the only place that knows the file's shape). `version` and `currency` repeat what `questions.yaml` says (that
 * file stays the one the client reads) and must agree with it; `deadline` is the filing deadline of the annual return;
 * `adapter` the country adapter and versions the pack needs; `extends` names the pack this one builds on (CY08 flattens
 * it at build time, so it is checked here but the runtime never resolves it and the header does not carry it). `scope`
 * is `full` when left out; a `monthly` pack (TX26) has no `questions.yaml` to agree with.
 */
object PackHeaders {
    const val FILE = "pack.yaml"
    private val mapper = ObjectMapper().registerKotlinModule()

    /** Whether the pack folder of [key] has a header. */
    fun exists(key: JurisdictionKey): Boolean = PackHeaders::class.java.getResource(key.file(FILE)) != null

    /** Reads and checks `rulepacks/<country>/<year>/pack.yaml`; fails with the reason when anything is wrong. */
    fun load(key: JurisdictionKey): PackHeader {
        val stream =
            PackHeaders::class.java.getResourceAsStream(key.file(FILE))
                ?: throw IllegalArgumentException("no pack.yaml for $key")
        return parse(stream.use { it.reader(Charsets.UTF_8).readText() })
    }

    /** Builds a checked header from YAML text (also used by tests with a deliberately bad file). */
    fun parse(yaml: String): PackHeader {
        val tree: Any =
            org.yaml.snakeyaml
                .Yaml()
                .load(yaml)
        val file =
            try {
                mapper.convertValue(tree, PackHeaderFile::class.java)
            } catch (e: IllegalArgumentException) {
                // Jackson wraps the check that failed in init; keep its message as the reason
                throw IllegalArgumentException(generateSequence<Throwable>(e) { it.cause }.last().message ?: "bad pack.yaml", e)
            }
        return file.toHeader()
    }

    /** Fails unless [header] belongs in the folder of [key]. */
    fun requireFolder(
        header: PackHeader,
        key: JurisdictionKey,
    ) = require(header.key == key) { "pack.yaml in $key says ${header.key}" }

    /** Fails unless [header] belongs in the folder of [key] and agrees with the pack's `questions.yaml`. */
    fun requireMatches(
        header: PackHeader,
        key: JurisdictionKey,
        pack: RulePack,
    ) {
        requireFolder(header, key)
        require(pack.taxYear == key.taxYear) { "questions.yaml of $key says tax year ${pack.taxYear}" }
        require(pack.version == header.version) { "pack.yaml of $key says version ${header.version}, questions.yaml ${pack.version}" }
        require(pack.currency == header.currency.currencyCode) {
            "pack.yaml of $key says currency ${header.currency}, questions.yaml ${pack.currency}"
        }
        PackLanguages.require("questions.yaml of $key", header.languages, pack.texts())
    }
}

/** `adapter:` of pack.yaml: the adapter id and the versions the pack works with (`bg`, `^1`). */
private data class AdapterField(
    val id: String,
    val range: String,
) {
    init {
        require(Regex("[a-z]{2,16}").matches(id)) { "adapter id must be lower-case letters: '$id'" }
        require(Regex("\\^?\\d+(\\.\\d+){0,2}").matches(range)) { "adapter range must look like ^1, ^1.2 or 1.2.3: '$range'" }
    }
}

/** pack.yaml as written, checked field by field when read; [toHeader] is the runtime header. */
private data class PackHeaderFile(
    val country: String,
    val year: Int,
    val version: String,
    val currency: String,
    val languages: List<String>,
    val deadline: String,
    val adapter: AdapterField,
    val extends: String? = null,
    val scope: String? = null,
) {
    init {
        require(Regex("[A-Z]{2}").matches(country)) { "pack.yaml: country must be ISO 3166-1 alpha-2: '$country'" }
        require(Regex("[A-Z]{3}").matches(currency)) { "pack.yaml: currency must be ISO 4217: '$currency'" }
        require(languages.isNotEmpty()) { "pack.yaml: languages must list at least one language" }
        require(languages.all { LocalText.isLanguageTag(it) }) { "pack.yaml: languages are BCP-47 language tags: $languages" }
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

    fun toHeader(): PackHeader =
        PackHeader(
            key = JurisdictionKey.of(country, year),
            version = version,
            currency = Currency.getInstance(currency),
            languages = languages,
            filingDeadline = LocalDate.parse(deadline),
            adapter = AdapterRequirement.parse("${adapter.id}@${adapter.range}"),
            scope = PackScope.of(scope),
        )
}
