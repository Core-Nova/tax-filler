package bg.taxfiller.engine.service

import bg.taxfiller.engine.dto.AnnualReturnItem
import bg.taxfiller.engine.dto.ObligationHintItem
import bg.taxfiller.engine.dto.ObligationQuestionsResponse
import bg.taxfiller.engine.dto.ObligationsRequest
import bg.taxfiller.engine.dto.ObligationsResponse
import bg.taxfiller.engine.dto.UndecidedObligationItem
import bg.taxfiller.engine.mapper.AmountHints
import bg.taxfiller.engine.mapper.ObligationMapper
import bg.taxfiller.engine.mapper.ObligationView
import bg.taxfiller.engine.model.FeatureFlags
import bg.taxfiller.engine.rules.Adapters
import bg.taxfiller.engine.rules.DeadlinePack
import bg.taxfiller.engine.rules.ObligationDates
import bg.taxfiller.engine.rules.ObligationEvaluator
import bg.taxfiller.engine.rules.ObligationPack
import bg.taxfiller.engine.rules.ObligationResult
import bg.taxfiller.engine.rules.RulePacks
import bg.taxfiller.jurisdiction.JurisdictionKey
import bg.taxfiller.web.NotFoundException
import org.springframework.stereotype.Service
import java.time.LocalDate

/**
 * What a person files, pays and registers (TX03), from the pack's `obligations.yaml`: the questions of the short profile and
 * the obligations its answers give. Everything is computed on the request and forgotten: answers are not stored, logged
 * or repeated in an error. Behind flag `portal.obligations` for the caller: 404 `not_found` while off.
 */
@Service
class ObligationService(
    private val packs: RulePacks,
    private val adapters: Adapters,
    private val flags: FeatureFlags,
) {
    /** [subject] is the caller's `sub`, the flag's targeting key. */
    fun questions(
        key: JurisdictionKey,
        subject: String?,
    ): ObligationQuestionsResponse {
        requireOn(subject)
        val pack = packs.obligations(key)
        val header = packs.header(key)
        val mapper = mapperFor(key, pack, LocalDate.of(key.taxYear, 1, 1))
        return ObligationQuestionsResponse(
            taxYear = key.taxYear,
            packVersion = header.version,
            currency = header.currency.currencyCode,
            languages = header.languages,
            questions = pack.questions.map(mapper::question),
        )
    }

    fun obligations(
        key: JurisdictionKey,
        request: ObligationsRequest,
        subject: String?,
    ): ObligationsResponse {
        requireOn(subject)
        val pack = packs.obligations(key)
        val asOf = IsoDates.parse(request.asOf, key.taxYear)
        val answers = ProfileAnswerReader(pack).read(request.answers)
        val evaluator = ObligationEvaluator(pack, key.taxYear, answers)
        val result = evaluator.evaluate()
        val kind = pack.kinds.firstOrNull { evaluator.all(it.`when`) == true }?.kind ?: DEFAULT_KIND
        val dates = ObligationDates(packs.deadlines(key), packs.holidays(key), answers)
        val mapper = mapperFor(key, pack, asOf)
        val header = packs.header(key)
        val views =
            result.applies.map {
                val event = it.obligation.event?.date
                ObligationView(it, dates.of(it.obligation), event.takeIf { date -> date !in answers.dates }, kind)
            }
        return ObligationsResponse(
            taxYear = key.taxYear,
            packVersion = header.version,
            currency = header.currency.currencyCode,
            asOf = asOf,
            annualReturn = annualReturnOf(pack, result),
            obligations = views.map(mapper::obligation).sortedWith(compareBy(nullsLast()) { it.next?.effectiveDue }),
            undecided = result.undecided.map { UndecidedObligationItem(it.obligation.key, it.obligation.title, it.missing) },
            hints = result.hints.map { ObligationHintItem(it.key, it.text) },
        )
    }

    private fun annualReturnOf(
        pack: ObligationPack,
        result: ObligationResult,
    ): AnnualReturnItem {
        val texts = pack.annualReturn
        return when {
            result.applies.any { it.obligation.key in texts.obligations } -> AnnualReturnItem("required", texts.required)
            result.undecided.any { it.obligation.key in texts.obligations } -> AnnualReturnItem("undecided", texts.undecided)
            else -> AnnualReturnItem("not_found", texts.notFound)
        }
    }

    private fun mapperFor(
        key: JurisdictionKey,
        pack: ObligationPack,
        asOf: LocalDate,
    ): ObligationMapper {
        val served = adapters.calculator(key)
        // a number is the one of the day asked about, inside the pack's year
        val day = asOf.coerceIn(LocalDate.of(key.taxYear, 1, 1), LocalDate.of(key.taxYear, DECEMBER, LAST_DAY))
        val amounts = AmountHints(pack, packs.header(key).currency.currencyCode, day) { served.calculator.parameter(served.pack, it, day) }
        return ObligationMapper(pack, packs.deadlines(key), packs.documents(key), amounts, asOf)
    }

    private fun requireOn(subject: String?) {
        if (!flags.enabled(FeatureFlags.OBLIGATIONS, subject)) throw NotFoundException()
    }

    private companion object {
        /** The payer of a fine when the pack's `kinds` name no other. */
        val DEFAULT_KIND = DeadlinePack.ENTITY_KINDS.first { it == "person" }
        const val DECEMBER = 12
        const val LAST_DAY = 31
    }
}
