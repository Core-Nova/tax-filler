package bg.taxfiller.engine.rules

import bg.taxfiller.jurisdiction.LocalText
import org.yaml.snakeyaml.Yaml

/**
 * Every text of a pack is in the pack's languages (CY19): each has the default language (the first of `pack.yaml`
 * `languages`) and no language the header does not declare ([LocalText.problems]). Checked when a pack is loaded at
 * start (questions, documents, deadlines, messages) and when a bundle is published (questions); `pnpm rulepacks:check`
 * makes the same check on every file before a commit.
 */
object PackLanguages {
    /** Fails with every problem of [texts] (path and text) of [file] against [languages]. */
    fun require(
        file: String,
        languages: List<String>,
        texts: List<Pair<String, LocalText>>,
    ) {
        val problems = texts.flatMap { (path, text) -> text.problems(path, languages) }
        require(problems.isEmpty()) { "$file: ${problems.take(MAX_LISTED).joinToString("; ")}" }
    }

    /**
     * The texts of a `messages.yaml` (sections of `key: {language: text}`, nested as in `ui`): a map whose values are
     * all strings is a text. A missing file has none.
     */
    fun messageTexts(bytes: ByteArray?): List<Pair<String, LocalText>> {
        if (bytes == null) return emptyList()
        val root = Yaml().load<Any?>(bytes.inputStream().reader(Charsets.UTF_8)) as? Map<*, *> ?: return emptyList()
        return texts("", root)
    }

    private fun texts(
        prefix: String,
        node: Map<*, *>,
    ): List<Pair<String, LocalText>> =
        node.entries.flatMap { (k, v) ->
            val path = if (prefix.isEmpty()) k.toString() else "$prefix.$k"
            when {
                v !is Map<*, *> || v.isEmpty() -> emptyList()
                v.values.all { it is String } -> listOf(path to LocalText(v.entries.associate { (l, t) -> l.toString() to t as String }))
                else -> texts(path, v)
            }
        }

    /** The most problems one message lists. */
    private const val MAX_LISTED = 10
}

/** Every text of the interview with its path: blocks, questions (with options) and outcomes. */
fun RulePack.texts(): List<Pair<String, LocalText>> =
    blocks.flatMap { b -> listOfNotNull("blocks.${b.key}.title" to b.title, b.guide?.let { "blocks.${b.key}.guide" to it }) } +
        questions.flatMap { q ->
            listOfNotNull(
                "questions.${q.key}.text" to q.text,
                q.help?.let { "questions.${q.key}.help" to it },
                q.placeholder?.let { "questions.${q.key}.placeholder" to it },
                q.guide?.let { "questions.${q.key}.guide" to it },
            ) + q.options.map { "questions.${q.key}.options.${it.value}" to it.label }
        } +
        outcomes.flatMap { o -> listOf("outcomes.${o.key}.title" to o.title, "outcomes.${o.key}.text" to o.text) }

/** Every text of the documents: titles, help, why and where (AF58), field labels and the labels of choice options. */
fun DocumentRules.texts(): List<Pair<String, LocalText>> =
    documents.flatMap { d ->
        listOfNotNull(
            "documents.${d.docType}.title" to d.title,
            "documents.${d.docType}.help" to d.help,
            d.why?.let { "documents.${d.docType}.why" to it },
            d.where?.let { "documents.${d.docType}.where" to it },
        )
    } +
        fields.flatMap { (type, list) ->
            list.flatMap { f ->
                listOf("fields.$type.${f.key}.label" to f.label) +
                    f.options.orEmpty().map { "fields.$type.${f.key}.options.${it.value}" to it.label }
            }
        }
