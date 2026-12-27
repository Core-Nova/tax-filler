package bg.taxfiller.engine.service

import bg.taxfiller.engine.rules.ObligationPack
import bg.taxfiller.engine.rules.ProfileAnswers
import bg.taxfiller.engine.rules.ProfileQuestion
import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus
import java.time.DateTimeException
import java.time.LocalDate

/**
 * Reads the answers of a request against the questions of the pack. A wrong one is 400 `validation_failed` naming the
 * question of the pack and a code, never the value sent: answers are personal and end up in no error and no log.
 */
class ProfileAnswerReader(
    private val pack: ObligationPack,
) {
    fun read(answers: Map<String, Any?>): ProfileAnswers {
        val given = answers.filterValues { it != null }
        if (given.keys.any { pack.question(it) == null }) throw invalid(ANSWERS, "unknown_question")
        val questions = pack.questions.filter { it.key in given }
        val (dates, choices) = questions.partition { it.type == ObligationPack.DATE }
        return ProfileAnswers(
            choices = choices.associate { it.key to choice(it, given[it.key]) },
            dates = dates.associate { it.key to date(it, given[it.key]) },
        )
    }

    private fun choice(
        question: ProfileQuestion,
        value: Any?,
    ): Set<String> {
        val many = question.type == ObligationPack.MULTI_CHOICE
        val values = if (many) value as? List<*> else (value as? String)?.let(::listOf)
        if (values == null || values.any { it !in question.values() }) throw invalid(question.key, "not_an_option")
        return values.map { it.toString() }.toSet()
    }

    private fun date(
        question: ProfileQuestion,
        value: Any?,
    ): LocalDate {
        val date =
            try {
                (value as? String)?.let(LocalDate::parse)
            } catch (_: DateTimeException) {
                null
            }
        if (date == null || date.year !in FIRST_YEAR..LAST_YEAR) throw invalid(question.key, "not_a_date")
        return date
    }

    private fun invalid(
        field: String,
        code: String,
    ) = ProblemException(
        HttpStatus.BAD_REQUEST,
        "validation_failed",
        "Some fields are not valid",
        extensions = mapOf("errors" to listOf(mapOf("field" to field, "code" to code))),
    )

    private companion object {
        const val ANSWERS = "answers"
        const val FIRST_YEAR = 1900
        const val LAST_YEAR = 2100
    }
}
