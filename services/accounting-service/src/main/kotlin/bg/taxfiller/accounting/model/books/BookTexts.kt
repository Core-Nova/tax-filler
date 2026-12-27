package bg.taxfiller.accounting.model.books

import bg.taxfiller.accounting.model.BgEn
import bg.taxfiller.accounting.model.EngineNote

/** What the books say to a person, by code. A code without a text is a mistake of ours and stops the start-up tests. */
data class BookTexts(
    val reasons: Map<String, BgEn>,
    val skipped: Map<String, BgEn>,
    val matching: Map<String, BgEn>,
    val checklist: Map<String, BgEn>,
    val notChecked: Map<String, BgEn>,
) {
    fun reason(code: String) = note(reasons, code)

    fun skipped(code: String) = note(skipped, code)

    fun matching(code: String) = note(matching, code)

    fun checklist(code: String) = note(checklist, code)

    fun notChecked(code: String) = note(notChecked, code)

    private fun note(
        texts: Map<String, BgEn>,
        code: String,
    ) = EngineNote(code, texts[code] ?: BgEn(code, code))
}
