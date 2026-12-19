package bg.taxfiller.identity.mapper

import bg.taxfiller.identity.model.LegalDocument
import org.yaml.snakeyaml.LoaderOptions
import org.yaml.snakeyaml.Yaml
import org.yaml.snakeyaml.constructor.SafeConstructor
import java.time.LocalDate
import java.time.ZoneOffset
import java.util.Date

/** The parsed docs/legal/versions.yaml (V05): the languages, the default first, and the documents in file order. */
data class LegalVersions(
    val languages: List<String>,
    val documents: List<LegalDocument>,
)

/** Turns docs/legal/versions.yaml into [LegalVersions]; anything unexpected fails, so a bad file stops the start. */
object LegalVersionsMapper {
    private val KEY = Regex("^[a-z][a-z-]{0,39}$")
    private val LANGUAGE = Regex("^[a-z]{2}$")
    private val VERSION = Regex("^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$")
    private const val MAX_CHANGES = 2000

    fun parse(text: String): LegalVersions {
        val root = Yaml(SafeConstructor(LoaderOptions())).load<Any?>(text) as? Map<*, *> ?: error("versions.yaml must be a map")
        val languages = (root["languages"] as? List<*>)?.map { it.toString() }.orEmpty()
        require(languages.isNotEmpty() && languages.all { it.matches(LANGUAGE) }) { "versions.yaml needs two-letter languages" }
        val documents = root["documents"] as? Map<*, *> ?: error("versions.yaml needs documents")
        return LegalVersions(languages, documents.map { (key, value) -> document(key.toString(), value, languages) })
    }

    private fun document(
        key: String,
        value: Any?,
        languages: List<String>,
    ): LegalDocument {
        val fields = value as? Map<*, *> ?: error("legal document $key must be a map")
        val file = fields["file"]?.toString().orEmpty()
        val version = fields["version"]?.toString().orEmpty()
        require(key.matches(KEY)) { "legal document key $key must be lower case" }
        require(file.matches(KEY)) { "legal document $key needs a file name without suffix" }
        require(version.matches(VERSION)) { "legal document $key needs a version" }
        val material = fields["material"]?.let { it as? Boolean ?: error("legal document $key: material is true or false") } ?: true
        val stillAccepted = versions(key, fields["still-accepted"])
        require(material == stillAccepted.isEmpty()) {
            "legal document $key: a material version accepts no earlier version, one that is not lists the versions that still count"
        }
        require(version !in stillAccepted) { "legal document $key: still-accepted lists earlier versions only" }
        val changes = changes(key, fields["changes"], languages)
        return LegalDocument(key, file, version, date(fields["effective"]), languages, material, stillAccepted, changes)
    }

    /** V07: the earlier versions whose acceptance still counts (a version that is not material). */
    private fun versions(
        key: String,
        value: Any?,
    ): List<String> {
        val list = (value ?: return emptyList()) as? List<*> ?: error("legal document $key: still-accepted is a list")
        val versions = list.map { it.toString() }
        require(versions.all { it.matches(VERSION) }) { "legal document $key: still-accepted holds versions" }
        return versions
    }

    /** V07: "what changed", one short text per language; when given, every language needs one. */
    private fun changes(
        key: String,
        value: Any?,
        languages: List<String>,
    ): Map<String, String> {
        val map = (value ?: return emptyMap()) as? Map<*, *> ?: error("legal document $key: changes is a map of languages")
        val changes = map.entries.associate { (lang, text) -> lang.toString() to text?.toString().orEmpty().trim() }
        require(changes.keys == languages.toSet() && changes.values.all { it.isNotEmpty() && it.length <= MAX_CHANGES }) {
            "legal document $key: changes needs a text of at most $MAX_CHANGES characters in every language"
        }
        return changes
    }

    /** SnakeYAML reads an unquoted ISO date as a [Date] (midnight UTC) and a quoted one as a string; both are accepted. */
    private fun date(value: Any?): LocalDate? =
        when (value) {
            null -> null
            is Date -> value.toInstant().atZone(ZoneOffset.UTC).toLocalDate()
            else -> LocalDate.parse(value.toString())
        }
}
