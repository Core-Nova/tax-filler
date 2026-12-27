package bg.taxfiller.engine.dto

import bg.taxfiller.engine.model.MoneySerializer
import bg.taxfiller.jurisdiction.LocalText
import com.fasterxml.jackson.databind.annotation.JsonSerialize
import java.math.BigDecimal
import java.time.LocalDate

/**
 * Body of `POST /v1/{country}/{year}/obligations`: the day the answer is for ([asOf], ISO) and the answers by question key:
 * `yes`, `no`, an option, a list of options or an ISO date. Text and lists only; read by `ProfileAnswerReader`.
 */
data class ObligationsRequest(
    val asOf: String? = null,
    val answers: Map<String, Any?> = emptyMap(),
)

/** A number to show beside a question or an obligation; [unit] is the currency code or `percent`. */
data class AmountHint(
    val key: String,
    val title: LocalText,
    val value: String,
    val unit: String,
    val legalRef: String?,
    val verify: Boolean,
)

/** One answer to choose. */
data class QuestionOption(
    val value: String,
    val label: LocalText,
)

/** Ask the question when an earlier one was answered with one of [any]. */
data class AskWhenItem(
    val question: String,
    val any: List<String>,
)

/** One question of the short profile; asked when one of [askWhen] holds (empty: always). */
data class ObligationQuestionItem(
    val key: String,
    val type: String,
    val text: LocalText,
    val help: LocalText?,
    val options: List<QuestionOption>,
    val askWhen: List<AskWhenItem>,
    val optional: Boolean,
    val amounts: List<AmountHint>,
)

/** Answer of `GET /v1/{country}/{year}/obligation-questions`. */
data class ObligationQuestionsResponse(
    val taxYear: Int,
    val packVersion: String,
    val currency: String,
    val languages: List<String>,
    val questions: List<ObligationQuestionItem>,
)

/** Why an obligation applies: the reason in plain words and the questions whose answers gave it. */
data class ObligationReasonItem(
    val text: LocalText,
    val questions: List<String>,
)

/** One date: statutory [due], [effectiveDue] after days off, [passed] seen from `asOf`; [optional]: a discount, not a duty. */
data class ObligationDateItem(
    val ruleKey: String,
    val title: LocalText,
    val period: String?,
    val due: LocalDate,
    val effectiveDue: LocalDate,
    val passed: Boolean,
    val optional: Boolean,
)

/** A document to have at hand; [known]: the product has a type for it. Not [certain]: an open question decides whether it is needed. */
data class ObligationDocumentItem(
    val docType: String,
    val title: LocalText,
    val known: Boolean,
    val certain: Boolean,
)

/** The fine for missing the next date; amounts are null when none is known for that day, never invented. */
data class ObligationPenaltyItem(
    val key: String,
    val legalRef: String,
    @get:JsonSerialize(using = MoneySerializer::class) val min: BigDecimal?,
    @get:JsonSerialize(using = MoneySerializer::class) val max: BigDecimal?,
    @get:JsonSerialize(using = MoneySerializer::class) val repeatMin: BigDecimal?,
    @get:JsonSerialize(using = MoneySerializer::class) val repeatMax: BigDecimal?,
    val interest: String?,
    val note: LocalText?,
    val verify: Boolean,
)

/** What the product does for it today: `yes`, `partly` or `no`. */
data class ObligationSupportItem(
    val level: String,
    val note: LocalText?,
)

/** One thing the person files, pays or registers. */
data class PersonObligationItem(
    val key: String,
    val code: String,
    val title: LocalText,
    val actions: List<String>,
    val authority: String,
    val recurrence: String,
    val optional: Boolean,
    val reasons: List<ObligationReasonItem>,
    val next: ObligationDateItem?,
    val dates: List<ObligationDateItem>,
    /** The date question to answer before the dates are known; null when nothing is missing. */
    val needsDate: String?,
    val legalRef: String,
    val note: LocalText?,
    val documents: List<ObligationDocumentItem>,
    val amounts: List<AmountHint>,
    val penalty: ObligationPenaltyItem?,
    val support: ObligationSupportItem,
    val verify: Boolean,
)

/** An obligation the answers do not settle yet and the questions that do. */
data class UndecidedObligationItem(
    val key: String,
    val title: LocalText,
    val missing: List<String>,
)

/** What can be said of the yearly return: [status] `required`, `undecided` or `not_found`, never "not needed". */
data class AnnualReturnItem(
    val status: String,
    val text: LocalText,
)

/** A thing to know beside the list. */
data class ObligationHintItem(
    val key: String,
    val text: LocalText,
)

/** Answer of `POST /v1/{country}/{year}/obligations`: by next date, those without one last. Computed, not stored. */
data class ObligationsResponse(
    val taxYear: Int,
    val packVersion: String,
    val currency: String,
    val asOf: LocalDate,
    val annualReturn: AnnualReturnItem,
    val obligations: List<PersonObligationItem>,
    val undecided: List<UndecidedObligationItem>,
    val hints: List<ObligationHintItem>,
)
