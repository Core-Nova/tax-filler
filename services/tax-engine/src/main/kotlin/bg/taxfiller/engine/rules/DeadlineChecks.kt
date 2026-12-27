package bg.taxfiller.engine.rules

import java.math.BigDecimal
import java.time.LocalDate

/** The load-time checks of a [DeadlinePack]: a pack that breaks one stops the service with a message naming the entry. */
internal class DeadlineChecks(
    private val pack: DeadlinePack,
) {
    private val penaltyKeys = pack.penalties.map { it.key }.toSet()
    private val conditions = ConditionChecks(pack.facts)

    fun run() {
        require(pack.deadlines.isNotEmpty()) { "deadlines.yaml lists no deadlines" }
        requireUnique("deadline", pack.deadlines.map { it.key } + pack.events.map { it.key })
        requireUnique("penalty", pack.penalties.map { it.key })
        requireUnique("obligation service", pack.obligations.map { it.serviceKey })
        conditions.checkFacts()
        pack.deadlines.forEach(::checkDeadline)
        pack.events.forEach(::checkEvent)
        pack.obligations.forEach(::checkObligation)
        checkReached()
        pack.penalties.forEach(PenaltyChecks::check)
        DeadlineCalendar.occurrences(pack).forEach(::checkInPeriod)
        requireUnique("correction", pack.corrections.map { it.returnRule })
        pack.corrections.forEach(::checkCorrection)
    }

    private fun checkDeadline(rule: DeadlineRule) {
        val what = "deadline ${rule.key}"
        checkNamed(what, rule.key, rule.legalRef, rule.penalty)
        require(rule.period in DeadlinePack.PERIODS) { "$what: unknown period '${rule.period}' (${DeadlinePack.PERIODS.sorted()})" }
        require(rule.quarters == null || rule.period == DeadlinePack.QUARTER) { "$what: quarters only with period quarter" }
        require(rule.months == null || rule.period == DeadlinePack.MONTH) { "$what: months only with period month" }
        rule.quarters?.let { require(distinctIn(it, DeadlinePack.QUARTERS)) { "$what: quarters must be distinct numbers 1 to 4" } }
        rule.months?.let { require(distinctIn(it, DeadlinePack.MONTHS)) { "$what: months must be distinct numbers 1 to 12" } }
        require((rule.due == DeadlinePack.NO_DUE) == (rule.dates != null)) { "$what: needs either due or dates" }
        if (rule.dates != null) checkDates(what, rule) else checkRuleDue(what, rule)
        conditions.check(what, rule.conditions)
    }

    private fun checkRuleDue(
        what: String,
        rule: DeadlineRule,
    ) {
        DeadlinePack.checkDue(what, rule.due)
        require(rule.due.from == null || (rule.due.from == DeadlinePack.YEAR_BEFORE && rule.period == DeadlinePack.YEAR)) {
            "$what: from is only '${DeadlinePack.YEAR_BEFORE}', and only with period year"
        }
    }

    private fun checkDates(
        what: String,
        rule: DeadlineRule,
    ) {
        val dates = rule.dates.orEmpty()
        require(dates.all { FIXED_DATE.matches(it) }) { "$what: dates are MM-DD or YYYY-MM-DD" }
        require(dates.size == DeadlineCalendar.periodsOf(rule, pack.taxYear).size) { "$what: dates must be one per period" }
    }

    /** A date before its period ends is a mistake (monthsAfterPeriod 0 typed for 1) unless the rule says it is meant. */
    private fun checkInPeriod(occurrence: DeadlineOccurrence) {
        require(occurrence.rule.duringPeriod || !occurrence.due.isBefore(occurrence.periodEnd)) {
            "deadline ${occurrence.rule.key}: ${occurrence.due} is before the end of ${occurrence.period}; say duringPeriod if it is meant"
        }
    }

    private fun checkEvent(rule: EventRule) {
        val what = "event ${rule.key}"
        checkNamed(what, rule.key, rule.legalRef, rule.penalty)
        val term = rule.term
        val counts = listOfNotNull(term.days, term.workingDays, term.months)
        require(counts.size + listOf(term.due != null, term.given).count { it } == 1) {
            "$what: term is exactly one of days, workingDays, months, due and given"
        }
        require(counts.all { it in 1..MAX_TERM }) { "$what: a term is 1 to $MAX_TERM" }
        require(!term.before || term.days != null || term.months != null) { "$what: before only with days or months" }
        term.due?.let {
            DeadlinePack.checkDue(what, it)
            require(it.from == null) { "$what: from is only for a yearly deadline" }
        }
    }

    private fun checkNamed(
        what: String,
        key: String,
        legalRef: String,
        penalty: String?,
    ) {
        require(KEY.matches(key)) { "${what.substringBefore(' ')} key '$key' is not snake_case" }
        require(legalRef.isNotBlank()) { "$what needs a legalRef" }
        require(penalty == null || penalty in penaltyKeys) { "$what: unknown penalty '$penalty'" }
    }

    private fun checkObligation(obligation: Obligation) {
        val name = obligation.serviceKey
        require(SERVICE_KEY.matches(name)) { "obligation service key '$name' is not a catalogue key" }
        require(obligation.entityKinds.isNotEmpty() && obligation.entityKinds.all { it in DeadlinePack.ENTITY_KINDS }) {
            "obligation $name: entity kinds must be some of ${DeadlinePack.ENTITY_KINDS}"
        }
        require(obligation.deadlines.isNotEmpty() || obligation.events.isNotEmpty()) { "obligation $name lists no deadlines" }
        obligation.deadlines.forEach { require(pack.deadline(it) != null) { "obligation $name: unknown deadline '$it'" } }
        obligation.events.forEach { require(pack.event(it) != null) { "obligation $name: unknown event '$it'" } }
        obligation.conditions.forEach {
            require(it.deadline in obligation.deadlines) { "obligation $name: conditions for '${it.deadline}', which it does not bring" }
            require(it.conditions.isNotEmpty()) { "obligation $name: no conditions for '${it.deadline}'" }
            conditions.check("obligation $name", it.conditions)
        }
    }

    private fun checkReached() {
        val used = pack.obligations.flatMap { it.deadlines + it.events }.toSet()
        pack.deadlines.filterNot { it.people }.forEach {
            require(it.key in used) { "deadline ${it.key} is in no obligation, so nothing would make it" }
        }
        pack.events.filterNot { it.people }.forEach {
            require(it.key in used) { "event ${it.key} is in no obligation, so nothing would make it" }
        }
    }

    /** A correction window belongs to a yearly return and ends after that return's own deadline. */
    private fun checkCorrection(correction: CorrectionRule) {
        val name = correction.returnRule
        val rule = pack.deadline(name) ?: throw IllegalArgumentException("correction: unknown deadline '$name'")
        require(rule.period == DeadlinePack.YEAR) { "correction $name: only a yearly return can be corrected" }
        require(correction.legalRef.isNotBlank()) { "correction $name needs a legalRef" }
        DeadlinePack.checkDue("correction $name", correction.correctionDue)
        val window = DeadlineCalendar.correctionWindow(rule, correction, pack.taxYear)
        require(window.correctionLimit.isAfter(window.filingDeadline)) { "correction $name: the limit must be after the return's deadline" }
    }

    private fun distinctIn(
        numbers: List<Int>,
        max: Int,
    ): Boolean = numbers.isNotEmpty() && numbers.all { it in 1..max } && numbers.toSet().size == numbers.size

    private fun requireUnique(
        what: String,
        keys: List<String>,
    ) = require(
        keys.toSet().size == keys.size,
    ) { "two ${what}s with one key: ${keys.groupBy { it }.filter { it.value.size > 1 }.keys}" }

    companion object {
        private const val MAX_TERM = 366
        val KEY = Regex("^[a-z][a-z0-9_]*$")

        /** The catalogue key pattern of practice-service services (`serviceKey`). */
        private val SERVICE_KEY = Regex("^[a-z][a-z0-9_]{1,39}$")
        private val FIXED_DATE = Regex("^(\\d{4}-)?\\d{2}-\\d{2}$")
    }
}

/** The checks of facts and of the conditions that ask them. */
internal class ConditionChecks(
    facts: List<Fact>,
) {
    private val all = facts
    private val byKey = facts.associateBy { it.key }

    fun checkFacts() {
        require(byKey.size == all.size) { "two facts with one key" }
        all.forEach {
            require(DeadlineChecks.KEY.matches(it.key)) { "fact key '${it.key}' is not snake_case" }
            require(it.type in TYPES) { "fact ${it.key}: unknown type '${it.type}' ($TYPES)" }
            require((it.type == DeadlinePack.ENTITY_KIND) == (it.key == DeadlinePack.ENTITY_KIND)) {
                "fact ${it.key}: only '${DeadlinePack.ENTITY_KIND}' has the type of that name"
            }
        }
    }

    fun check(
        what: String,
        conditions: List<FactCondition>,
    ) = conditions.forEach { c ->
        val fact = byKey[c.fact] ?: throw IllegalArgumentException("$what: unknown fact '${c.fact}'")
        require(c.op in DeadlinePack.OPS) { "$what: unknown comparison '${c.op}' (${DeadlinePack.OPS})" }
        val valid =
            when (fact.type) {
                BOOLEAN -> c.op == "eq" && c.value in BOOLEANS
                MONEY -> AMOUNT.matches(c.value)
                else -> c.op in DeadlinePack.EQUALITY && c.value in DeadlinePack.ENTITY_KINDS
            }
        require(valid) { "$what: '${c.op} ${c.value}' does not fit the ${fact.type} fact ${c.fact}" }
    }

    private companion object {
        const val BOOLEAN = "boolean"
        const val MONEY = "money"
        val TYPES = listOf(BOOLEAN, MONEY, DeadlinePack.ENTITY_KIND)
        val BOOLEANS = setOf("true", "false")
        val AMOUNT = Regex("^\\d{1,15}(\\.\\d{1,2})?$")
    }
}

/** The checks of the fines. */
internal object PenaltyChecks {
    fun check(penalty: PenaltyRange) {
        val what = "penalty ${penalty.key}"
        require(DeadlineChecks.KEY.matches(penalty.key)) { "penalty key '${penalty.key}' is not snake_case" }
        require(penalty.legalRef.isNotBlank()) { "$what needs a legalRef" }
        checkRange(what, listOf(penalty.min, penalty.max), listOf(null, penalty.repeatMax))
        val hasAmount = penalty.max != null || penalty.amounts.isNotEmpty()
        require(hasAmount || penalty.verify) { "$what has no amount and is not marked verify" }
        require(penalty.convertedFrom == null || penalty.verify) { "$what: a converted amount stays verify" }
        require(penalty.amounts.isEmpty() || listOfNotNull(penalty.min, penalty.max, penalty.repeatMax).isEmpty()) {
            "$what: either one range or amounts"
        }
        penalty.amounts.forEach { checkAmount(what, it) }
    }

    private fun checkAmount(
        what: String,
        row: PenaltyAmount,
    ) {
        checkRange(what, listOf(row.min, row.max), listOf(row.repeatMin, row.repeatMax))
        require(row.min != null || row.max != null) { "$what: a row of amounts needs min or max" }
        require(row.convertedFrom == null || row.verify) { "$what: a converted amount stays verify" }
        require(row.entityKinds == null || (row.entityKinds.isNotEmpty() && row.entityKinds.all { it in DeadlinePack.ENTITY_KINDS })) {
            "$what: entity kinds must be some of ${DeadlinePack.ENTITY_KINDS}"
        }
        val from = row.validFrom?.let(LocalDate::parse)
        val to = row.validTo?.let(LocalDate::parse)
        require(from == null || to == null || !to.isBefore(from)) { "$what: validTo before validFrom" }
    }

    /** [first] and [repeated] are a minimum and a maximum each. */
    private fun checkRange(
        what: String,
        first: List<BigDecimal?>,
        repeated: List<BigDecimal?>,
    ) {
        val (min, max) = first
        val (repeatMin, repeatMax) = repeated
        listOfNotNull(min, max, repeatMin, repeatMax).forEach {
            require(it.signum() >= 0 && it.scale() <= 2) { "$what: amounts are non-negative with at most 2 decimals" }
        }
        require(ordered(min, max)) { "$what: min above max" }
        require(ordered(repeatMin, repeatMax)) { "$what: repeatMin above repeatMax" }
        require(ordered(max, repeatMax)) { "$what: repeatMax below max" }
    }

    private fun ordered(
        low: BigDecimal?,
        high: BigDecimal?,
    ): Boolean = low == null || high == null || low <= high
}
