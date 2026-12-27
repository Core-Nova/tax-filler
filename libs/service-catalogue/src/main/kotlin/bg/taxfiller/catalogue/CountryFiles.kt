package bg.taxfiller.catalogue

import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.dataformat.yaml.YAMLFactory
import com.fasterxml.jackson.module.kotlin.registerKotlinModule
import java.io.InputStream
import java.util.concurrent.ConcurrentHashMap

/**
 * The data file `<folder>/<CC>.yaml` of a country, read and checked once. The check is strict (unknown fields, and what
 * [problems] finds), so a bad edit fails the build and never reaches a firm.
 */
internal class CountryFiles<T : Any>(
    private val folder: String,
    private val shape: Class<T>,
    private val problems: (T, String) -> List<String>,
    private val open: (String) -> InputStream?,
) {
    private val yaml = ObjectMapper(YAMLFactory()).registerKotlinModule()
    private val loaded = ConcurrentHashMap<String, T>()

    fun of(country: String): T? {
        if (!COUNTRY.matches(country)) return null
        loaded[country]?.let { return it }
        val stream = open("/$folder/$country.yaml") ?: return null
        val data = stream.use { yaml.readValue(it, shape) }
        val found = problems(data, country)
        if (found.isNotEmpty()) throw InvalidCatalogueException("$folder $country: ${found.joinToString("; ")}")
        return loaded.putIfAbsent(country, data) ?: data
    }

    private companion object {
        val COUNTRY = Regex("^[A-Z]{2}$")
    }
}
