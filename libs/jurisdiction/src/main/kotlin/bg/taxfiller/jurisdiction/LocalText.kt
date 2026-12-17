package bg.taxfiller.jurisdiction

/**
 * A text in the languages its pack offers, as a map from language code ("bg", "en", "de") to text. Which languages
 * exist is the pack's business ([PackHeader.languages]); the interface layer names none of them.
 */
data class LocalText(
    val byLanguage: Map<String, String>,
) {
    init {
        require(byLanguage.isNotEmpty()) { "a text needs at least one language" }
    }

    /** The text in [language], else in [fallback], else in the first language it has. */
    fun inLanguage(
        language: String,
        fallback: String = DEFAULT_FALLBACK,
    ): String = byLanguage[language] ?: byLanguage[fallback] ?: byLanguage.values.first()

    /** The fallback language. */
    companion object {
        /** The language shown when the person's own is missing (design: "the person's language or English"). */
        const val DEFAULT_FALLBACK = "en"
    }
}
