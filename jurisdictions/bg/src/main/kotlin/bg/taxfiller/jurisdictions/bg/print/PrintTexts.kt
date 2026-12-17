package bg.taxfiller.jurisdictions.bg.print

import org.yaml.snakeyaml.Yaml

/**
 * The texts of the printed return from the pack's `messages.yaml`, section `pdf` (CY15): the title, the footer every page
 * carries, the page label, the PDF's document title and subject and the file name; `{year}`, `{page}` and `{pages}` are
 * filled in here. Every key needs both languages: a pack without them cannot print (the request fails, nothing is guessed).
 */
internal class PrintTexts private constructor(
    private val texts: Map<String, Pair<String, String>>,
) {
    /** The title of the first page, in Bulgarian and English. */
    fun title(year: Int): Pair<String, String> = both(TITLE, "year" to year.toString())

    /** The footer lines, Bulgarian then English. */
    fun footer(): List<String> = both(FOOTER).toList()

    /** `стр. 1 / 3 · page 1 / 3`. */
    fun pageLabel(
        page: Int,
        pages: Int,
    ): String {
        val (bg, en) = both(PAGE, "page" to page.toString(), "pages" to pages.toString())
        return "$bg · $en"
    }

    /** The PDF's document title (its information dictionary), in English like the file name. */
    fun documentTitle(year: Int): String = both(DOCUMENT_TITLE, "year" to year.toString()).second

    /** The PDF's subject. */
    fun documentSubject(): String = both(DOCUMENT_SUBJECT).second

    /** The file name to offer for the PDF. */
    fun fileName(year: Int): String = both(FILE_NAME, "year" to year.toString()).second

    private fun both(
        key: String,
        vararg values: Pair<String, String>,
    ): Pair<String, String> {
        val (bg, en) = texts.getValue(key)
        return fill(bg, values) to fill(en, values)
    }

    private fun fill(
        text: String,
        values: Array<out Pair<String, String>>,
    ): String = values.fold(text) { acc, (k, v) -> acc.replace("{$k}", v) }

    companion object {
        const val FILE = "messages.yaml"
        private const val SECTION = "pdf"
        private const val TITLE = "title"
        private const val FOOTER = "footer"
        private const val PAGE = "page"
        private const val DOCUMENT_TITLE = "document_title"
        private const val DOCUMENT_SUBJECT = "document_subject"
        private const val FILE_NAME = "file_name"
        val KEYS = listOf(TITLE, FOOTER, PAGE, DOCUMENT_TITLE, DOCUMENT_SUBJECT, FILE_NAME)

        /** Reads the `pdf` section of a pack's messages; fails naming the first key or language that is missing. */
        fun parse(messages: ByteArray): PrintTexts {
            val root: Map<String, Any?> = Yaml().load(messages.toString(Charsets.UTF_8)) ?: emptyMap()
            val section = root[SECTION] as? Map<*, *> ?: throw IllegalStateException("the pack's messages have no section $SECTION")
            return PrintTexts(KEYS.associateWith { key -> text(section[key], key) })
        }

        private fun text(
            raw: Any?,
            key: String,
        ): Pair<String, String> {
            val entry = raw as? Map<*, *> ?: throw IllegalStateException("the pack's messages lack $SECTION.$key")
            val bg = entry["bg"] as? String
            val en = entry["en"] as? String
            check(!bg.isNullOrBlank() && !en.isNullOrBlank()) { "$SECTION.$key needs both bg and en" }
            return bg to en
        }
    }
}
