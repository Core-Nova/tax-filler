package bg.taxfiller.jurisdictions.bg.model

import bg.taxfiller.jurisdiction.LocalText

/** A text of the Bulgarian packs, in their two languages (`languages: [bg, en]` in pack.yaml); serialised as `{bg, en}`. */
data class Text(
    val bg: String,
    val en: String,
) {
    /** The same text as the country-neutral [LocalText]. */
    fun toLocal(): LocalText = LocalText(mapOf("bg" to bg, "en" to en))
}
