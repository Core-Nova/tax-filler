package bg.taxfiller.engine.rules

import bg.taxfiller.jurisdiction.LocalText
import com.fasterxml.jackson.annotation.JsonCreator
import java.math.BigDecimal
import java.time.LocalDate

/** One answer a [ProfileQuestion] offers. */
data class ProfileOption(
    val value: String,
    val label: LocalText,
)

/**
 * One condition on the answers; exactly one form is used: [question] with [any] (answered with one of them), with [none]
 * (answered, and with none of them) or with [inYear] (a date in the tax year or later), a [group] or a [notGroup].
 */
data class AnswerCondition(
    val question: String? = null,
    val any: List<String>? = null,
    val none: List<String>? = null,
    val inYear: Boolean = false,
    val group: String? = null,
    val notGroup: String? = null,
)

/**
 * One question of the short profile (`questions` of `obligations.yaml`). [askWhen]: asked when one of them holds (empty:
 * always); not asked counts as "no". [optional]: left out counts as "no" too. [amounts] are shown beside it. [row] is the
 * row of the decision list it comes from.
 */
data class ProfileQuestion(
    val key: String,
    val type: String,
    val text: LocalText,
    val help: LocalText? = null,
    val row: String? = null,
    val options: List<ProfileOption> = emptyList(),
    val askWhen: List<AnswerCondition> = emptyList(),
    val optional: Boolean = false,
    val amounts: List<String> = emptyList(),
) {
    /** The answers that fit: the options, or yes and no; empty for a date. */
    fun values(): List<String> = if (type == ObligationPack.YES_NO) listOf("yes", "no") else options.map { it.value }
}

/** A name for conditions used often: one list of [any] must hold as a whole. */
data class AnswerGroup(
    val key: String,
    val any: List<List<AnswerCondition>>,
)

/** One reason an obligation applies: all of [when] hold (empty: always). [text] says why in plain words. */
data class ObligationReason(
    val `when`: List<AnswerCondition>,
    val text: LocalText,
)

/** A term of `deadlines.yaml` `events` that starts on the date answered to the question [date]. */
data class ObligationEvent(
    val rule: String,
    val date: String,
)

/** What the product does for an obligation today: [level] yes, partly or no. */
data class ObligationSupport(
    val level: String,
    val note: LocalText? = null,
)

/**
 * A document to have at hand, by its type: for everyone when [when] is empty, else when all of it holds. Written as the plain type or
 * as `{ type, when }`; a condition an open question decides keeps the document, marked as not certain.
 */
data class ObligationDocument
    @JsonCreator(mode = JsonCreator.Mode.PROPERTIES)
    constructor(
        val type: String,
        val `when`: List<AnswerCondition> = emptyList(),
    ) {
        /** The short form. */
        companion object {
            @JvmStatic
            @JsonCreator(mode = JsonCreator.Mode.DELEGATING)
            fun always(type: String): ObligationDocument = ObligationDocument(type)
        }
    }

/**
 * Something a person may owe (`obligations`): reasons in [because] (one is enough), unless all of [unless] hold; a choice
 * and not a duty when [optional] or all of [optionalWhen] hold; only together with [alongside]. Dates come from the
 * [deadlines] of `deadlines.yaml` cut by the date questions [from] and [until], from an [event] or from the correction
 * window of the return [correctionOf]. None of them: no date is known, the [note] says what is. No [support]: the pack's
 * `unsupported`.
 */
data class PersonObligation(
    val key: String,
    val code: String,
    val title: LocalText,
    val actions: List<String>,
    val authority: String,
    val recurrence: String,
    val because: List<ObligationReason>,
    val unless: List<AnswerCondition> = emptyList(),
    val optional: Boolean = false,
    val optionalWhen: List<AnswerCondition> = emptyList(),
    val alongside: String? = null,
    val deadlines: List<String> = emptyList(),
    val from: String? = null,
    val until: String? = null,
    val event: ObligationEvent? = null,
    val correctionOf: String? = null,
    val legalRef: String,
    val note: LocalText? = null,
    val documents: List<ObligationDocument> = emptyList(),
    val amounts: List<String> = emptyList(),
    val penalty: String? = null,
    val support: ObligationSupport? = null,
    val verify: Boolean = true,
)

/** Something to tell beside the list when all of [when] hold. */
data class ObligationHint(
    val key: String,
    val `when`: List<AnswerCondition>,
    val text: LocalText,
)

/** A number beside a question or an obligation, for days from [validFrom] to [validTo]; or the pack's [parameter]. */
data class ObligationAmount(
    val key: String,
    val title: LocalText,
    val value: BigDecimal? = null,
    val percent: Boolean = false,
    val parameter: String? = null,
    val validFrom: String? = null,
    val validTo: String? = null,
    val legalRef: String? = null,
    val verify: Boolean = true,
) {
    fun covers(day: LocalDate): Boolean =
        (validFrom == null || !day.isBefore(LocalDate.parse(validFrom))) && (validTo == null || !day.isAfter(LocalDate.parse(validTo)))
}

/** Whose fines apply: the entity [kind] of the penalties when all of [when] hold. */
data class PayerKind(
    val kind: String,
    val `when`: List<AnswerCondition>,
)

/** What to say about the yearly return: one of [obligations] applies, may apply, or none was found (never "not needed"). */
data class AnnualReturnTexts(
    val obligations: List<String>,
    val required: LocalText,
    val undecided: LocalText,
    val notFound: LocalText,
)
