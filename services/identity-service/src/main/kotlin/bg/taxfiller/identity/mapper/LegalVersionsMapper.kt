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
        return LegalDocument(key, file, version, date(fields["effective"]), languages)
    }

    /** SnakeYAML reads an unquoted ISO date as a [Date] (midnight UTC) and a quoted one as a string; both are accepted. */
    private fun date(value: Any?): LocalDate? =
        when (value) {
            null -> null
            is Date -> value.toInstant().atZone(ZoneOffset.UTC).toLocalDate()
            else -> LocalDate.parse(value.toString())
        }
}
