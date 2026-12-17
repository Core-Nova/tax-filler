package bg.taxfiller.work.model

/** One field a template may use (`{client.name}`): [key] is the placeholder, [source] where the value comes from. */
data class TemplateField(
    val key: String,
    val source: String,
)

/** The text after the fields are filled: plain, HTML-escaped (for an HTML e-mail), and the fields that had no value. */
data class RenderedText(
    val text: String,
    val html: String,
    val missing: List<String>,
)

/**
 * The fields a firm template may use. A fixed list: saving a template with any other field is refused
 * (`unknown_field`). `job.*`, `deadline` and `today` are filled by the service from the job; the rest come from the
 * caller's context (the client and entity names live in practice-service, the firm and sender names in identity).
 */
object TemplateFields {
    const val SOURCE_JOB = "job"
    const val SOURCE_CONTEXT = "context"

    val ALL: List<TemplateField> =
        listOf(
            TemplateField("client.name", SOURCE_CONTEXT),
            TemplateField("entity.name", SOURCE_CONTEXT),
            TemplateField("firm.name", SOURCE_CONTEXT),
            TemplateField("sender.name", SOURCE_CONTEXT),
            TemplateField("job.title", SOURCE_JOB),
            TemplateField("job.period", SOURCE_JOB),
            TemplateField("job.service", SOURCE_JOB),
            TemplateField("deadline", SOURCE_JOB),
            TemplateField("today", SOURCE_JOB),
        )

    val KEYS: Set<String> = ALL.map { it.key }.toSet()
    val FROM_CONTEXT: Set<String> = ALL.filter { it.source == SOURCE_CONTEXT }.map { it.key }.toSet()
}

/**
 * The placeholder engine: `{field}` and nothing else. No expressions, no code, no nested lookups: a token is replaced
 * by the value of that exact field or left as it is when there is none. Values are never scanned again, so a value
 * holding `{client.name}` stays text. Anything that does not look like a token (`{ x }`, `{}`) is plain text.
 */
object TemplateText {
    private val TOKEN = Regex("\\{([a-z][a-z0-9]*(?:\\.[a-z][a-z0-9]*)?)}")
    private val CONTROL = Regex("[\\u0000-\\u001f\\u007f]")
    private const val MAX_VALUE = 200

    /** The fields [text] names, once each, in order. */
    fun fields(text: String): List<String> =
        TOKEN
            .findAll(text)
            .map { it.groupValues[1] }
            .distinct()
            .toList()

    /** The fields of [text] that are not in [TemplateFields]. */
    fun unknown(text: String): List<String> = fields(text).filter { it !in TemplateFields.KEYS }

    /** A value as it may be put into a text: control characters become spaces, at most 200 characters. */
    fun clean(value: String): String = value.replace(CONTROL, " ").trim().take(MAX_VALUE)

    fun render(
        text: String,
        values: Map<String, String>,
    ): RenderedText {
        val plain = StringBuilder()
        val html = StringBuilder()
        val missing = linkedSetOf<String>()
        var last = 0
        for (match in TOKEN.findAll(text)) {
            val literal = text.substring(last, match.range.first)
            plain.append(literal)
            html.append(escapeHtml(literal))
            val value = values[match.groupValues[1]]
            if (value == null) missing += match.groupValues[1]
            val shown = value ?: match.value
            plain.append(shown)
            html.append(escapeHtml(shown))
            last = match.range.last + 1
        }
        val rest = text.substring(last)
        plain.append(rest)
        html.append(escapeHtml(rest))
        return RenderedText(plain.toString(), html.toString().replace("\r\n", "\n").replace("\n", "<br>"), missing.toList())
    }

    /** Text for an HTML e-mail: the five characters that open markup or an attribute. */
    fun escapeHtml(text: String): String =
        buildString(text.length) {
            for (c in text) {
                when (c) {
                    '&' -> append("&amp;")
                    '<' -> append("&lt;")
                    '>' -> append("&gt;")
                    '"' -> append("&quot;")
                    '\'' -> append("&#39;")
                    else -> append(c)
                }
            }
        }
}
