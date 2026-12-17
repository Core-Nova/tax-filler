package bg.taxfiller.jurisdiction

/**
 * A text in the languages its pack offers (CY19), as a map from BCP-47 language tag ("bg", "en", "de", "pt-BR") to
 * text. Which languages exist is the pack's business ([PackHeader.languages], the first being the pack's default);
 * the interface layer names none of them. On the wire it is the map itself (`{"bg": "…", "en": "…"}`, contract
 * `LocalText`), so a Bulgarian pack's texts keep the shape they always had.
 *
 * Fallback rule ([inLanguage]): the language asked for, else [DEFAULT_FALLBACK] (English, design: "the person's
 * language or English"), else the pack's default language, else the first language the text has. A checked pack
 * ([problems]) has its default language in every text, so the rule always ends in a text the pack wrote.
 */
data class LocalText(
    val byLanguage: Map<String, String>,
) {
    init {
        require(byLanguage.isNotEmpty()) { "a text needs at least one language" }
        byLanguage.keys.forEach { require(isLanguageTag(it)) { "not a BCP-47 language tag: $it" } }
    }

    /** The text in [language], else in [fallback], else in the first language it has. */
    fun inLanguage(
        language: String,
        fallback: String = DEFAULT_FALLBACK,
    ): String = byLanguage[language] ?: byLanguage[fallback] ?: byLanguage.values.first()

    /**
     * The text in [language] by the fallback rule, with the pack's [languages] (default first): [language], English,
     * the pack's default, the first language the text has. A null [language] means the pack's default.
     */
    fun inLanguage(
        language: String?,
        languages: List<String>,
    ): String {
        val default = languages.firstOrNull()
        return sequenceOf(language ?: default, DEFAULT_FALLBACK, default)
            .firstNotNullOfOrNull { it?.let(byLanguage::get) }
            ?: byLanguage.values.first()
    }

    /**
     * What is wrong with this text in a pack whose languages are [languages] (default first), as messages naming
     * [where]: the default language is missing or blank, a language the pack does not declare, a blank text.
     */
    fun problems(
        where: String,
        languages: List<String>,
    ): List<String> {
        val default = languages.firstOrNull()
        val missing =
            listOfNotNull(default)
                .filter { byLanguage[it].isNullOrBlank() }
                .map { "$where has no text in the pack's default language $it" }
        val undeclared = (byLanguage.keys - languages.toSet()).map { "$where has a text in $it, which the pack does not declare" }
        val blank =
            byLanguage
                .filter { (language, text) -> language != default && text.isBlank() }
                .map { (language, _) -> "$where has a blank text in $language" }
        return missing + undeclared + blank
    }

    /** The fallback language and the tag format. */
    companion object {
        /** The language shown when the person's own is missing (design: "the person's language or English"). */
        const val DEFAULT_FALLBACK = "en"

        /**
         * A BCP-47 tag as packs use it: a primary language subtag of two or three lower-case letters (ISO 639; the
         * range qaa-qtz is left for local use), then optional subtags (script, region) of 2 to 8 letters or digits.
         */
        private val LANGUAGE_TAG = Regex("[a-z]{2,3}(-[A-Za-z0-9]{2,8})*")

        /** Whether [tag] is a language tag a pack may use (see [LANGUAGE_TAG]). */
        fun isLanguageTag(tag: String): Boolean = LANGUAGE_TAG.matches(tag)

        /** A text from language and text pairs, for example `LocalText.of("bg" to "Данък", "en" to "Tax")`. */
        fun of(vararg texts: Pair<String, String>): LocalText = LocalText(linkedMapOf(*texts))
    }
}
