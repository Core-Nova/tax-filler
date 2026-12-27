package bg.taxfiller.engine.rules

import bg.taxfiller.jurisdiction.JurisdictionKey
import bg.taxfiller.jurisdiction.LocalText
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.module.kotlin.registerKotlinModule
import java.time.DateTimeException

/**
 * `rulepacks/<country>/<year>/deadlines.yaml` (AX11, TX02): the facts conditions may ask, the deadlines and event terms, the
 * services that bring them and the fines, checked when built ([DeadlineChecks]). Every deadline of the year is computed once
 * here as well, so a date that does not exist (31 April) fails at load.
 */
data class DeadlinePack(
    val taxYear: Int,
    val currency: String,
    val deadlines: List<DeadlineRule>,
    val obligations: List<Obligation>,
    val penalties: List<PenaltyRange> = emptyList(),
    val corrections: List<CorrectionRule> = emptyList(),
    val facts: List<Fact> = emptyList(),
    val events: List<EventRule> = emptyList(),
) {
    init {
        DeadlineChecks(this).run()
    }

    /** The rule named [key], or null. */
    fun deadline(key: String): DeadlineRule? = deadlines.firstOrNull { it.key == key }

    /** The event rule named [key], or null. */
    fun event(key: String): EventRule? = events.firstOrNull { it.key == key }

    /** The fine named [key], or null. */
    fun penalty(key: String?): PenaltyRange? = penalties.firstOrNull { it.key == key }

    /** Service keys whose obligations bring [deadlineKey], in file order. */
    fun serviceKeysOf(deadlineKey: String): List<String> = obligations.filter { deadlineKey in it.deadlines }.map { it.serviceKey }

    /** Service keys whose obligations bring the event [eventKey], in file order. */
    fun serviceKeysOfEvent(eventKey: String): List<String> = obligations.filter { eventKey in it.events }.map { it.serviceKey }

    /**
     * Entity kinds of the obligations that bring [deadlineKey], in the order of [ENTITY_KINDS], without the kinds its own
     * condition on `entity_kind` rules out.
     */
    fun entityKindsOf(deadlineKey: String): List<String> {
        val kinds = obligations.filter { deadlineKey in it.deadlines }.flatMap { it.entityKinds }.toSet()
        val asked = deadline(deadlineKey)?.conditions.orEmpty().filter { it.fact == ENTITY_KIND }
        return ENTITY_KINDS.filter { kind -> kind in kinds && asked.all { (it.op == "eq") == (it.value == kind) } }
    }

    /** Every text people read, with its path, for the language check at start. */
    fun texts(): List<Pair<String, LocalText>> =
        facts.map { "facts.${it.key}.title" to it.title } +
            deadlines.map { "deadlines.${it.key}.title" to it.title } +
            events.flatMap { listOf("events.${it.key}.title" to it.title, "events.${it.key}.event" to it.event) } +
            penalties.flatMap { p ->
                listOfNotNull(p.note?.let { "penalties.${p.key}.note" to it }) +
                    p.amounts.mapNotNull { a -> a.who?.let { "penalties.${p.key}.who" to it } }
            }

    companion object {
        const val MONTH = "month"
        const val QUARTER = "quarter"
        const val YEAR = "year"
        const val LAST = "last"
        const val YEAR_BEFORE = "year_before"
        const val QUARTERS = 4
        const val MONTHS = 12

        /** The length of a fixed date without a year (`MM-DD`). */
        const val MONTH_DAY_LENGTH = 5

        /** The fact answered by the entity itself, with one of [ENTITY_KINDS]. */
        const val ENTITY_KIND = "entity_kind"
        val PERIODS = setOf(MONTH, QUARTER, YEAR)
        val EQUALITY = listOf("eq", "ne")
        val OPS = EQUALITY + listOf("lt", "lte", "gt", "gte")

        /** Stands for "no `due`": the rule then lists `dates`. */
        val NO_DUE = DueRule(0, "")

        /** The entity kinds of practice-service (`EntityData.entityKind`). */
        val ENTITY_KINDS = listOf("company", "sole_trader", "person", "association")
        private const val MAX_MONTHS_AFTER = 24
        private const val MAX_DAY = 31
        private val mapper = ObjectMapper().registerKotlinModule().registerModule(LocalTextJson.module)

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
