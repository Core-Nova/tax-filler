package bg.taxfiller.engine.rules

import bg.taxfiller.jurisdiction.JurisdictionKey
import bg.taxfiller.jurisdiction.LocalText
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.module.kotlin.registerKotlinModule
import java.math.BigDecimal
import java.time.DateTimeException

/**
 * When a deadline falls: [day] (a day of the month as text, or `last`) of the month [monthsAfterPeriod] whole months
 * after the month its period ends in. Monthly VAT for March with 1 and 14 is 14 April; the year 2026 with 4 and 30 is
 * 30 April 2027. The statutory date only: no move off weekends or holidays (see [DeadlineCalendar]).
 */
data class DueRule(
    val monthsAfterPeriod: Int,
    val day: String,
)

/**
 * One filing obligation of a tax year (`deadlines` in `deadlines.yaml`). [period] is `month`, `quarter` or `year`;
 * [quarters] narrows a quarterly one (advance tax has no Q4). [penalty] names an entry of `penalties`. [verify]: the
 * rule was not checked against the primary source.
 */
data class DeadlineRule(
    val key: String,
    val title: LocalText,
    val period: String,
    val quarters: List<Int>? = null,
    val due: DueRule,
    val legalRef: String,
    val penalty: String? = null,
    val verify: Boolean = true,
)

/** Which deadlines a service of the firm's catalogue ([serviceKey]) brings, for which entity kinds. */
data class Obligation(
    val serviceKey: String,
    val entityKinds: List<String>,
    val deadlines: List<String>,
)

/**
 * How long a filed return may be corrected (PV20, `corrections` in `deadlines.yaml`): [returnRule] names the yearly
 * deadline of the return (until then a new full return replaces the filed one); [correctionDue] is the last day of the
 * one correction allowed after it; later only the NRA's own correction procedure is left. [verify]: not checked against
 * the primary source.
 */
data class CorrectionRule(
    val returnRule: String,
    val correctionDue: DueRule,
    val legalRef: String,
    val verify: Boolean = true,
)

/** Amounts of a fine as the skills give them in another currency, before conversion. */
data class ConvertedFrom(
    val currency: String,
    val min: BigDecimal? = null,
    val max: BigDecimal? = null,
    val repeatMax: BigDecimal? = null,
)

/** A fine range in the pack currency; an amount the law or the skills do not give stays null, never invented. */
data class PenaltyRange(
    val key: String,
    val legalRef: String,
    val min: BigDecimal? = null,
    val max: BigDecimal? = null,
    val repeatMax: BigDecimal? = null,
    val convertedFrom: ConvertedFrom? = null,
    val interest: String? = null,
    val verify: Boolean = true,
)

/**
 * `rulepacks/<country>/<year>/deadlines.yaml` (AX11): deadlines, obligations and penalties of a tax year, checked when built.
 * Every deadline of the year is computed once here as well, so a date that does not exist (31 April) fails at load.
 */
data class DeadlinePack(
    val taxYear: Int,
    val currency: String,
    val deadlines: List<DeadlineRule>,
    val obligations: List<Obligation>,
    val penalties: List<PenaltyRange> = emptyList(),
    val corrections: List<CorrectionRule> = emptyList(),
) {
    init {
        require(deadlines.isNotEmpty()) { "deadlines.yaml lists no deadlines" }
        requireUnique("deadline", deadlines.map { it.key })
        requireUnique("penalty", penalties.map { it.key })
        requireUnique("obligation service", obligations.map { it.serviceKey })
        val penaltyKeys = penalties.map { it.key }.toSet()
        deadlines.forEach { checkDeadline(it, penaltyKeys) }
        val deadlineKeys = deadlines.map { it.key }.toSet()
        obligations.forEach { checkObligation(it, deadlineKeys) }
        val used = obligations.flatMap { it.deadlines }.toSet()
        deadlines.forEach { require(it.key in used) { "deadline ${it.key} is in no obligation, so nothing would make it" } }
        penalties.forEach { checkPenalty(it) }
        DeadlineCalendar.occurrences(this)
        requireUnique("correction", corrections.map { it.returnRule })
        corrections.forEach { checkCorrection(it) }
    }

    /** Service keys whose obligations bring [deadlineKey], in file order. */
    fun serviceKeysOf(deadlineKey: String): List<String> = obligations.filter { deadlineKey in it.deadlines }.map { it.serviceKey }

    /** Entity kinds of the obligations that bring [deadlineKey], in the order of [ENTITY_KINDS]. */
    fun entityKindsOf(deadlineKey: String): List<String> {
        val kinds = obligations.filter { deadlineKey in it.deadlines }.flatMap { it.entityKinds }.toSet()
        return ENTITY_KINDS.filter { it in kinds }
    }

    private fun checkDeadline(
        rule: DeadlineRule,
        penaltyKeys: Set<String>,
    ) {
        require(KEY.matches(rule.key)) { "deadline key '${rule.key}' is not snake_case" }
        require(rule.legalRef.isNotBlank()) { "deadline ${rule.key} needs a legalRef" }
        require(rule.period in PERIODS) { "deadline ${rule.key}: unknown period '${rule.period}' (${PERIODS.sorted()})" }
        require(rule.quarters == null || rule.period == QUARTER) { "deadline ${rule.key}: quarters only with period quarter" }
        rule.quarters?.let { q ->
            require(q.isNotEmpty() && q.all { it in 1..QUARTERS } && q.toSet().size == q.size) {
                "deadline ${rule.key}: quarters must be distinct numbers 1 to 4"
            }
        }
        checkDue("deadline ${rule.key}", rule.due)
        require(rule.penalty == null || rule.penalty in penaltyKeys) { "deadline ${rule.key}: unknown penalty '${rule.penalty}'" }
    }

    private fun checkObligation(
        obligation: Obligation,
        deadlineKeys: Set<String>,
    ) {
        val name = obligation.serviceKey
        require(SERVICE_KEY.matches(name)) { "obligation service key '$name' is not a catalogue key" }
        require(obligation.entityKinds.isNotEmpty() && obligation.entityKinds.all { it in ENTITY_KINDS }) {
            "obligation $name: entity kinds must be some of $ENTITY_KINDS"
        }
        require(obligation.deadlines.isNotEmpty()) { "obligation $name lists no deadlines" }
        obligation.deadlines.forEach { require(it in deadlineKeys) { "obligation $name: unknown deadline '$it'" } }
    }

    /** A correction window belongs to a yearly return and ends after that return's own deadline. */
    private fun checkCorrection(correction: CorrectionRule) {
        val name = correction.returnRule
        val rule = deadlines.firstOrNull { it.key == name } ?: throw IllegalArgumentException("correction: unknown deadline '$name'")
        require(rule.period == YEAR) { "correction $name: only a yearly return can be corrected" }
        require(correction.legalRef.isNotBlank()) { "correction $name needs a legalRef" }
        require(correction.correctionDue.monthsAfterPeriod in 0..MAX_MONTHS_AFTER) {
            "correction $name: monthsAfterPeriod must be 0 to $MAX_MONTHS_AFTER"
        }
        val window = DeadlineCalendar.correctionWindow(rule, correction, taxYear)
        require(window.correctionLimit.isAfter(window.filingDeadline)) { "correction $name: the limit must be after the return's deadline" }
    }

    private fun checkPenalty(penalty: PenaltyRange) {
        require(KEY.matches(penalty.key)) { "penalty key '${penalty.key}' is not snake_case" }
        require(penalty.legalRef.isNotBlank()) { "penalty ${penalty.key} needs a legalRef" }
        val amounts = listOfNotNull(penalty.min, penalty.max, penalty.repeatMax)
        amounts.forEach {
            require(it.signum() >= 0 && it.scale() <= 2) { "penalty ${penalty.key}: amounts are non-negative with at most 2 decimals" }
        }
        require(penalty.min == null || penalty.max == null || penalty.min <= penalty.max) { "penalty ${penalty.key}: min above max" }
        require(penalty.max == null || penalty.repeatMax == null || penalty.max <= penalty.repeatMax) {
            "penalty ${penalty.key}: repeatMax below max"
        }
        require(penalty.max != null || penalty.verify) { "penalty ${penalty.key} has no amount and is not marked verify" }
        require(penalty.convertedFrom == null || penalty.verify) { "penalty ${penalty.key}: a converted amount stays verify" }
    }

    companion object {
        const val MONTH = "month"
        const val QUARTER = "quarter"
        const val YEAR = "year"
        const val LAST = "last"
        const val QUARTERS = 4
        val PERIODS = setOf(MONTH, QUARTER, YEAR)

        /** The entity kinds of practice-service (`EntityData.entityKind`). */
        val ENTITY_KINDS = listOf("company", "sole_trader", "person", "association")
        private const val MAX_MONTHS_AFTER = 24
        private const val MAX_DAY = 31
        private val KEY = Regex("^[a-z][a-z0-9_]*$")

        /** The catalogue key pattern of practice-service services (`serviceKey`). */
        private val SERVICE_KEY = Regex("^[a-z][a-z0-9_]{1,39}$")
        private val mapper = ObjectMapper().registerKotlinModule().registerModule(LocalTextJson.module)

        private fun requireUnique(
            what: String,
            keys: List<String>,
        ) = require(
            keys.toSet().size == keys.size,
        ) { "two ${what}s with one key: ${keys.groupBy { it }.filter { it.value.size > 1 }.keys}" }

        /**
         * A due shape that can make a date: 0 to 24 months after the period, a day 1 to 31 or `last`. Shared by the
         * deadlines, a document's `availableFrom` (AF58) and the payment discount's `until` (AF60); [what] names the
         * entry in the error.
         */
        fun checkDue(
            what: String,
            due: DueRule,
        ) {
            require(due.monthsAfterPeriod in 0..MAX_MONTHS_AFTER) { "$what: monthsAfterPeriod must be 0 to $MAX_MONTHS_AFTER" }
            require(due.day == LAST || (due.day.toIntOrNull() ?: 0) in 1..MAX_DAY) { "$what: day must be 1 to 31 or '$LAST'" }
        }

        /** Whether the pack has a `deadlines.yaml` (a pack without one has no deadlines section: 404). */
        fun exists(key: JurisdictionKey): Boolean = DeadlinePack::class.java.getResource(path(key)) != null

        /** Reads and checks `rulepacks/<country>/<year>/deadlines.yaml`; fails with the reason when anything is wrong. */
        fun load(key: JurisdictionKey): DeadlinePack {
            val stream =
                DeadlinePack::class.java.getResourceAsStream(path(key))
                    ?: throw IllegalArgumentException("no deadlines for $key")
            return parse(stream.use { it.reader(Charsets.UTF_8).readText() }).also {
                require(it.taxYear == key.taxYear) { "deadlines.yaml of $key says tax year ${it.taxYear}" }
            }
        }

        /** Builds a checked pack from YAML text (also used by tests with a deliberately bad file). */
        fun parse(yaml: String): DeadlinePack {
            val tree: Any =
                org.yaml.snakeyaml
                    .Yaml()
                    .load(yaml)
            return try {
                mapper.convertValue(tree, DeadlinePack::class.java)
            } catch (e: IllegalArgumentException) {
                // Jackson wraps the check that failed in init; keep its message as the reason
                throw IllegalArgumentException(rootMessage(e), e)
            }
        }

        private fun rootMessage(e: Throwable): String = generateSequence(e) { it.cause }.last().message ?: "bad deadlines.yaml"

        private fun path(key: JurisdictionKey) = key.file("deadlines.yaml")

        /** A date the rule makes that does not exist is a pack error, raised as such. */
        internal fun <T> dateOf(
            rule: DeadlineRule,
            make: () -> T,
        ): T =
            try {
                make()
            } catch (e: DateTimeException) {
                // no cause: the loader reports the innermost message, and this one names the rule
                throw IllegalArgumentException("deadline ${rule.key}: no such date (${e.message})")
            }
    }
}
