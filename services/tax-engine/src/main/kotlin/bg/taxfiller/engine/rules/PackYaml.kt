package bg.taxfiller.engine.rules

import bg.taxfiller.jurisdiction.JurisdictionKey
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule
import com.fasterxml.jackson.module.kotlin.registerKotlinModule
import org.yaml.snakeyaml.Yaml

/** Reads a file of a pack on the class path into its data class; an unknown key or a missing one is an error (TX10). */
object PackYaml {
    private val mapper: ObjectMapper =
        ObjectMapper()
            .registerKotlinModule()
            .registerModule(
                LocalTextJson.module,
            ).registerModule(JavaTimeModule())

    fun exists(
        key: JurisdictionKey,
        file: String,
    ): Boolean = PackYaml::class.java.getResource(key.file(file)) != null

    fun <T : Any> load(
        key: JurisdictionKey,
        file: String,
        type: Class<T>,
    ): T {
        val stream = PackYaml::class.java.getResourceAsStream(key.file(file)) ?: throw IllegalArgumentException("no $file for $key")
        return parse(stream.use { it.reader(Charsets.UTF_8).readText() }, file, type)
    }

    /** Builds the data class from YAML text (also used by tests with a deliberately bad file). */
    fun <T : Any> parse(
        yaml: String,
        file: String,
        type: Class<T>,
    ): T {
        val tree: Any = Yaml().load(yaml)
        return try {
            mapper.convertValue(tree, type)
        } catch (e: IllegalArgumentException) {
            throw IllegalArgumentException("$file: ${e.message}", e)
        }
    }
}
