package bg.taxfiller.engine

import bg.taxfiller.engine.rules.Interview

/** Answers to the relief and employment checks, and to S7, that every walk through the 2026 interview needs (DX16). */
internal val INTERVIEW_NO_RELIEFS: Map<String, Any> =
    mapOf(
        // shares or property abroad and large loans: asked of everyone (L3-10)
        "S7" to listOf("none"),
        // employment checks (DX16): asked only of employees, ignored otherwise
        "E4" to "yes",
        "E5" to "no",
        "S4" to "no",
        "L3" to "no",
        "L4" to "no",
        "L5" to "no",
        "L6" to "no",
        "L7" to "no",
        "L8" to "no",
        "L9" to "no",
        "L10" to "no",
    )

/** Answers the interview from start to finish with the given answers; returns the keys asked, in order. */
internal fun Interview.walkScript(script: Map<String, Any>): List<String> {
    val answers = LinkedHashMap<String, Any?>()
    val asked = mutableListOf<String>()
    while (true) {
        val step = next(answers)
        val q = step.question ?: break
        asked += q.key
        answers[q.key] = script[q.key] ?: error("the script has no answer for ${q.key}: ${q.text.byLanguage.getValue("en")}")
        check(asked.size < 200) { "interview does not terminate" }
    }
    return asked
}
