package bg.taxfiller.engine.rules

import bg.taxfiller.jurisdiction.LocalText

/**
 * Texts shown to people as they are, outside a computation (AF58 a document's `why` and `where`, AF60 the payment texts):
 * like notice texts they hold no placeholder to fill and no amount. An amount belongs in `parameters.yaml`, where it
 * has its article and its `provisional` mark, never in a sentence. Checked when the pack is loaded.
 */
object PlainText {
    /** `{name}`, `{{name}}`, `${name}`, `%s`, `%1$s`, `%d`: anything a template engine would fill. */
    private val PLACEHOLDER = Regex("[{}]|%(\\d+\\$)?[sdf]")

    /**
     * A number next to a currency (sign, ISO code or word; the dollar sign only before it, so `%1$s` stays a placeholder),
     * or a money shape with 2 decimals.
     */
    private val AMOUNT =
        Regex(
            "(\\d\\s*(€|eur\\b|bgn\\b|xts\\b|евро|лв|лева))|((€|\\$|\\beur|\\bbgn|\\bxts)\\s*\\d)|(\\d[.,]\\d{2}(?!\\d))",
            RegexOption.IGNORE_CASE,
        )

    /** What is wrong with [text] at [path] (each language): a placeholder or an amount. Empty when it is plain. */
    fun problems(
        path: String,
        text: LocalText,
    ): List<String> =
        text.byLanguage.flatMap { (language, value) ->
            listOfNotNull(
                PLACEHOLDER.find(value)?.let { "$path.$language holds a placeholder ('${it.value}')" },
                AMOUNT.find(value)?.let { "$path.$language holds an amount" },
            )
        }
}
