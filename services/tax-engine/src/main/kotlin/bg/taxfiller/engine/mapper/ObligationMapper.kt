package bg.taxfiller.engine.mapper

import bg.taxfiller.engine.dto.AskWhenItem
import bg.taxfiller.engine.dto.ObligationDateItem
import bg.taxfiller.engine.dto.ObligationDocumentItem
import bg.taxfiller.engine.dto.ObligationPenaltyItem
import bg.taxfiller.engine.dto.ObligationQuestionItem
import bg.taxfiller.engine.dto.ObligationReasonItem
import bg.taxfiller.engine.dto.ObligationSupportItem
import bg.taxfiller.engine.dto.PersonObligationItem
import bg.taxfiller.engine.dto.QuestionOption
import bg.taxfiller.engine.rules.AnswerCondition
import bg.taxfiller.engine.rules.AppliedDocument
import bg.taxfiller.engine.rules.AppliedObligation
import bg.taxfiller.engine.rules.DeadlinePack
import bg.taxfiller.engine.rules.DocumentRules
import bg.taxfiller.engine.rules.ObligationDate
import bg.taxfiller.engine.rules.ObligationPack
import bg.taxfiller.engine.rules.PersonObligation
import bg.taxfiller.engine.rules.ProfileQuestion
import java.time.LocalDate

/** One applied obligation with its [dates], the date question still open and the entity [kind] that would pay a fine. */
data class ObligationView(
    val applied: AppliedObligation,
    val dates: List<ObligationDate>,
    val needsDate: String?,
    val kind: String,
)

/** The questions and obligations of a [pack] as the API answers them, seen from [asOf]. */
class ObligationMapper(
    private val pack: ObligationPack,
    private val deadlines: DeadlinePack,
    private val documents: DocumentRules,
    private val amounts: AmountHints,
    private val asOf: LocalDate,
) {
    fun question(q: ProfileQuestion): ObligationQuestionItem =
        ObligationQuestionItem(
            key = q.key,
            type = q.type,
            text = q.text,
            help = q.help,
            options = q.options.map { QuestionOption(it.value, it.label) },
            askWhen = q.askWhen.map { AskWhenItem(requireNotNull(it.question), it.any.orEmpty()) },
            optional = q.optional,
            amounts = amounts.of(q.amounts),
        )

    fun obligation(view: ObligationView): PersonObligationItem {
        val o = view.applied.obligation
        val open = view.dates.filter { !passed(it) }
        val next = open.firstOrNull { !it.optional } ?: open.firstOrNull()
        return PersonObligationItem(
            key = o.key,
            code = o.code,
            title = o.title,
            actions = o.actions,
            authority = o.authority,
            recurrence = o.recurrence,
            optional = view.applied.optional,
            reasons = view.applied.reasons.map { ObligationReasonItem(it.text, questionsOf(it.`when`)) },
            next = next?.let(::date),
            dates = view.dates.map(::date),
            needsDate = view.needsDate,
            legalRef = o.legalRef,
            note = o.note,
            documents = view.applied.documents.map(::document),
            amounts = amounts.of(o.amounts),
            penalty = penalty(o, next ?: view.dates.lastOrNull(), view.kind),
            support = (o.support ?: pack.unsupported).let { ObligationSupportItem(it.level, it.note) },
            verify = o.verify || view.dates.any { it.verify },
        )
    }

    private fun passed(d: ObligationDate): Boolean = d.effective.isBefore(asOf)

    private fun date(d: ObligationDate): ObligationDateItem =
        ObligationDateItem(d.rule, d.title, d.period, d.due, d.effective, passed(d), d.optional)

    /** The questions behind the conditions of a reason; a group stands for the questions of its conditions. */
    private fun questionsOf(conditions: List<AnswerCondition>): List<String> =
        conditions
            .flatMap { c ->
                val group = pack.groups.firstOrNull { it.key == (c.group ?: c.notGroup) }
                listOfNotNull(c.question) +
                    group
                        ?.any
                        .orEmpty()
                        .flatten()
                        .mapNotNull { it.question }
            }.distinct()

    private fun document(document: AppliedDocument): ObligationDocumentItem {
        val known = documents.documents.firstOrNull { it.docType == document.type }
        return ObligationDocumentItem(
            document.type,
            known?.title ?: pack.documents.getValue(document.type),
            known != null,
            document.certain,
        )
    }

    /** The fine for missing [date], by the amounts in force the day after it; no date: today's. */
    private fun penalty(
        o: PersonObligation,
        date: ObligationDate?,
        kind: String,
    ): ObligationPenaltyItem? {
        val rule = deadlines.penalty(o.penalty ?: date?.penalty) ?: return null
        val amount = rule.amountOn(date?.effective?.plusDays(1) ?: asOf, kind)
        return ObligationPenaltyItem(
            key = rule.key,
            legalRef = rule.legalRef,
            min = amount?.min,
            max = amount?.max,
            repeatMin = amount?.repeatMin,
            repeatMax = amount?.repeatMax,
            interest = rule.interest,
            note = rule.note,
            verify = amount?.verify ?: rule.verify,
        )
    }
}
