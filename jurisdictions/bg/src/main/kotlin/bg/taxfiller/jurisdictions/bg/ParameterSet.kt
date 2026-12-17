package bg.taxfiller.jurisdictions.bg

import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.module.kotlin.registerKotlinModule
import java.math.BigDecimal
import java.time.LocalDate

/** One number (or list) of a tax year with its legal reference. `provisional` = must be verified before the year opens. */
data class Parameter(
    val key: String,
    val value: BigDecimal? = null,
    val list: List<String>? = null,
    /** For a reference: the text it stands for, such as an appendix number. */
    val text: String? = null,
    val unit: String,
    val article: String,
    val provisional: Boolean = false,
    val validFrom: LocalDate? = null,
    val validTo: LocalDate? = null,
) {
    fun covers(date: LocalDate?): Boolean =
        date == null ||
            ((validFrom == null || !date.isBefore(validFrom)) && (validTo == null || !date.isAfter(validTo)))
}

/** The parameters file of a pack (`rulepacks/<country>/<year>/parameters.yaml`), checked when loaded. */

data class ParameterSet(
    val taxYear: Int,
    val currency: String,
    val parameters: List<Parameter>,
) {
    private val byKey = parameters.groupBy { it.key }

    init {
        parameters.forEach { check(it) }
        byKey.forEach { (key, entries) ->
            val dated = entries.filter { it.validFrom != null || it.validTo != null }
            require(entries.size == 1 || dated.size == entries.size) { "parameter $key is repeated without date ranges" }
        }
    }

    private fun check(p: Parameter) {
        require(p.key.isNotBlank() && p.article.isNotBlank()) { "parameter ${p.key} needs a key and an article" }
        require(
            p.unit in UNITS || p.unit == currency,
        ) { "parameter ${p.key} has unit ${p.unit}: not ${UNITS.sorted()} or the pack's $currency" }
        require(p.value == null || p.list == null) { "parameter ${p.key} has both a value and a list" }
        if (p.unit == REFERENCE) {
            require(p.value == null && p.list == null) { "parameter ${p.key} is a reference and carries no number" }
        } else {
            require(p.value != null || p.list != null || p.provisional) { "parameter ${p.key} has no value and is not provisional" }
        }
        require((p.unit == LIST) == (p.list != null)) { "parameter ${p.key}: unit list and a list go together" }
        require(p.value == null || p.value.signum() >= 0) { "parameter ${p.key} is negative" }
    }

    fun find(
        key: String,
        at: LocalDate? = null,
    ): Parameter? = byKey[key]?.firstOrNull { it.covers(at) }

    fun get(
        key: String,
        at: LocalDate? = null,
    ): Parameter = find(key, at) ?: error("parameter $key is not defined for $taxYear")

    companion object {
        const val LIST = "list"
        const val REFERENCE = "reference"

        /** The units that are not money; a money parameter's unit is the pack's currency (`pack.yaml`, CY06). */
        val UNITS = setOf("percent", "count", LIST, REFERENCE)
        private val mapper = ObjectMapper().registerKotlinModule().findAndRegisterModules()

        /** The file of a pack that holds the parameters. */
        const val FILE = "parameters.yaml"

        /** Reads a pack's `parameters.yaml` (its bytes) and checks it; fails with the reason when anything is wrong. */
        fun parse(bytes: ByteArray): ParameterSet {
            val tree: Any =
                org.yaml.snakeyaml
                    .Yaml()
                    .load(bytes.inputStream().reader(Charsets.UTF_8))
            return mapper.convertValue(tree, ParameterSet::class.java)
        }
    }
}

/**
 * Reads parameters for one computation and remembers which provisional ones were used, so the
 * result can list them in `verify`. A fresh reader is made per request: no shared state.
 */
class ParameterReader(
    private val set: ParameterSet,
    private val date: LocalDate? = null,
) {
    private val used = sortedSetOf<String>()

    private fun read(
        key: String,
        at: LocalDate? = date,
    ): Parameter =
        set.get(key, at).also {
            if (it.provisional) used += it.key
        }

    /** The number of [key]; the call fails for a key that has none (a pack authoring error). */
    fun number(key: String): BigDecimal = read(key).value ?: error("parameter $key has no value")

    /** The number of [key] valid on [at], for a parameter that changes during the year (date ranges). */
    fun number(
        key: String,
        at: LocalDate,
    ): BigDecimal = read(key, at).value ?: error("parameter $key has no value on $at")

    /** The number of [key], or null when the amount is still unknown (provisional with no value). */
    fun numberOrNull(key: String): BigDecimal? = read(key).value

    fun list(key: String): List<String> = read(key).list ?: error("parameter $key is not a list")

    /** The text of a reference parameter, such as the appendix number of an income category. */
    fun text(key: String): String = read(key).text ?: error("parameter $key has no text")

    /** Whether the pack defines [key] at all: for an optional parameter whose presence is the fact (`discount.closed`). */
    fun has(key: String): Boolean = set.find(key, date) != null

    /** The legal reference of [key]; reading it does not count as using the number. */
    fun article(key: String): String = set.get(key, date).article

    fun provisionalUsed(): List<String> = used.toList()

    val currency: String get() = set.currency
}
