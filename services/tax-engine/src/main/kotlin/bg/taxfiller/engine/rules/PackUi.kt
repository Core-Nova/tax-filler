package bg.taxfiller.engine.rules

import org.yaml.snakeyaml.Yaml

/**
 * The `ui` section of a pack's `messages.yaml` (CY18): `key: {lang: text}` pairs, read country-neutrally (the engine
 * knows no country's words). Returned as language, then key. A missing file or section is empty; a malformed one fails.
 */
object PackUi {
    /** The file of a pack that holds the texts. */
    const val FILE = "messages.yaml"

    fun parse(bytes: ByteArray?): Map<String, Map<String, String>> {
        if (bytes == null) return emptyMap()
        val root = Yaml().load<Any?>(bytes.inputStream().reader(Charsets.UTF_8)) as? Map<*, *> ?: return emptyMap()
        val section = root["ui"] ?: return emptyMap()
        require(section is Map<*, *>) { "messages.yaml: ui must be a map" }
        val byLang = sortedMapOf<String, MutableMap<String, String>>()
        for ((key, texts) in flatten("", section)) {
            for ((lang, text) in texts) byLang.getOrPut(lang) { sortedMapOf() }[key] = text
        }
        return byLang
    }

    /** `a: {b: {bg: .., en: ..}}` becomes `a.b` with its texts; a node whose values are all strings is a text. */
    private fun flatten(
        prefix: String,
        node: Map<*, *>,
    ): List<Pair<String, Map<String, String>>> =
        node.entries.flatMap { (k, v) ->
            val key = if (prefix.isEmpty()) k.toString() else "$prefix.$k"
            require(v is Map<*, *>) { "messages.yaml: ui.$key must be a map of texts" }
            if (v.values.all { it is String }) {
                listOf(key to v.entries.associate { (l, t) -> l.toString() to t as String })
            } else {
                flatten(key, v)
            }
        }
}
