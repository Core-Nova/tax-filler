package bg.taxfiller.notification.model

/** Languages every template is written in. */
enum class TemplateLocale(
    val code: String,
) {
    BG("bg"),
    EN("en"),
    ;

    companion object {
        fun fromCode(code: String): TemplateLocale? = entries.firstOrNull { it.code == code.lowercase() }
    }
}

/** What a template parameter may hold. Only these kinds exist, so amounts and identifiers cannot be passed. */
enum class ParamKind {
    LINK,
    FIRST_NAME,
    DATE,

    /** Counts per kind of notice (AF20 digest): lines of `<count><TAB><label>`; no name, amount or text of a message. */
    COUNTS,

    /** A one-time code of 6 to 8 digits (AC07: the approval link's second step); nothing else passes. */
    CODE,

    /** The version label of a legal document (V15: `draft`, `2027-01`): letters, digits, dots and hyphens, at most 32. */
    VERSION,
    ;

    companion object {
        fun fromCode(code: String): ParamKind? = entries.firstOrNull { it.name.equals(code, ignoreCase = true) }
    }
}

/**
 * One allowed parameter of a template, with the value used for previews and the build test. An [optional] one (V15) may
 * be left out; it is used only inside a section `{{#name}}...{{/name}}` of the same name or of another optional param,
 * and the optional params of a template are given all together or not at all.
 */
data class ParamSpec(
    val name: String,
    val kind: ParamKind,
    val sample: String,
    val optional: Boolean = false,
)

/** The HTML and plain-text version of one piece of copy. */
data class TemplateBody(
    val html: String,
    val text: String,
)

/** One email template: subjects and bodies per language plus the parameters it may use. */
data class EmailTemplate(
    val name: String,
    val subjects: Map<TemplateLocale, String>,
    val params: Map<String, ParamSpec>,
    val bodies: Map<TemplateLocale, TemplateBody>,
    val category: EmailCategory = EmailCategory.TRANSACTIONAL,
) {
    fun sampleParams(): Map<String, String> = params.mapValues { it.value.sample }
}

/** The shared frame around every template: one column, one button style, one footer per language. */
data class EmailLayout(
    val html: String,
    val text: String,
    val footers: Map<TemplateLocale, TemplateBody>,
    val buttonStyle: String,
)

/** A finished message body, ready for an [OutgoingEmail]. */
data class RenderedEmail(
    val subject: String,
    val html: String,
    val text: String,
)
