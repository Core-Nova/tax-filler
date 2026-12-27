package bg.taxfiller.engine

import bg.taxfiller.engine.rules.DeadlinePack
import bg.taxfiller.engine.rules.HolidayCalendar
import bg.taxfiller.engine.rules.ObligationDate
import bg.taxfiller.engine.rules.ObligationDates
import bg.taxfiller.engine.rules.ObligationEvaluator
import bg.taxfiller.engine.rules.ObligationPack
import bg.taxfiller.engine.rules.ObligationResult
import bg.taxfiller.engine.service.ProfileAnswerReader
import bg.taxfiller.jurisdiction.JurisdictionKey

/** The BG 2026 obligations for the tests of TX03, with answers filled in like a person who says "no" to the rest. */
internal object ObligationFixtures {
    val KEY = JurisdictionKey.of("BG", 2026)
    val PACK: ObligationPack = ObligationPack.load(KEY)
    val DEADLINES: DeadlinePack = DeadlinePack.load(KEY)
    private val HOLIDAYS: HolidayCalendar = HolidayCalendar.load(KEY)
    private val NO_FOR = mapOf("resident" to "yes", "employer_settled" to "all", "trader_sales" to "low", "vat" to "no")

    /** [answers] with "no", none of the options or the neutral option for every other question except the dates. */
    fun filled(answers: Map<String, Any?>): Map<String, Any?> =
        PACK.questions
            .filter { it.type != ObligationPack.DATE }
            .associate { it.key to neutral(it.key, it.type) }
            .filterValues { it != null } + answers

    fun evaluate(answers: Map<String, Any?>): ObligationResult =
        ObligationEvaluator(PACK, KEY.taxYear, ProfileAnswerReader(PACK).read(answers)).evaluate()

    fun dates(
        key: String,
        answers: Map<String, Any?> = emptyMap(),
    ): List<ObligationDate> =
        ObligationDates(DEADLINES, HOLIDAYS, ProfileAnswerReader(PACK).read(answers)).of(PACK.obligations.first { it.key == key })

    private fun neutral(
        key: String,
        type: String,
    ): Any? =
        when (type) {
            ObligationPack.YES_NO -> "no"
            ObligationPack.MULTI_CHOICE -> emptyList<String>()
            else -> NO_FOR[key]
        }
}
