package bg.taxfiller.accounting.model

import com.fasterxml.jackson.annotation.JsonValue

/** A text of the rule pack in both languages. */
data class BgEn(
    val bg: String,
    val en: String,
)

/** Something the engine wants said, by its key: an unconfirmed rule, a check it could not make, a question for a person. */
data class EngineNote(
    val key: String,
    val text: BgEn,
)

/** Whether a finding keeps the month from being filed. */
enum class Severity(
    @get:JsonValue val key: String,
) {
    BLOCKS_FILING("blocks_filing"),
    WARNING("warning"),
}

/** Something the month still needs: a stable [code], how many of it, and whether the month cannot be checked without it. */
data class MissingItem(
    val code: String,
    val count: Int = 1,
    val blocking: Boolean = true,
)
