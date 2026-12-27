package bg.taxfiller.work.service

import bg.taxfiller.work.model.RuleCondition
import bg.taxfiller.work.model.RuleDeadline

/** A deadline somebody has to decide on, with the [conditions] nobody can answer here. */
data class OpenDeadline(
    val deadline: RuleDeadline,
    val conditions: List<RuleCondition>,
)

/** The deadlines of one company or person: those it surely has, and the possible ones. */
data class Applicable(
    val applies: List<RuleDeadline>,
    val possible: List<OpenDeadline>,
)

/**
 * Which deadlines of a rule pack an entity has, from what work-service knows of it: the services of its jobs (TX02). The
 * entity kind is not stored here; it is narrowed to the kinds every one of those services is for (a sole trader's return is
 * only a sole trader's). A condition that stays open, an optional deadline and one that comes once make it possible, never
 * sure. A pack without conditions (before TX02) gives only sure ones.
 */
class DeadlineApplicability(
    private val deadlines: List<RuleDeadline>,
) {
    /** The entity kinds of each service, as far as the pack's deadlines name them. */
    private val kindsOfService: Map<String, Set<String>> =
        deadlines.flatMap { d -> d.services.map { (service, terms) -> service to terms.entityKinds } }.toMap()

    fun of(serviceKeys: Collection<String>): Applicable {
        val kinds = possibleKinds(serviceKeys)
        val applies = mutableListOf<RuleDeadline>()
        val possible = mutableListOf<OpenDeadline>()
        deadlines.forEach { deadline ->
            val open = deadline.serviceKeys.filter { it in serviceKeys }.mapNotNull { openConditions(deadline, it, kinds) }
            val least = open.minByOrNull { it.size }
            when {
                least == null -> Unit
                least.isEmpty() && !deadline.optional && !deadline.once -> applies += deadline
                else -> possible += OpenDeadline(deadline, least)
            }
        }
        return Applicable(applies, possible)
    }

    /** The kinds all the services are for; empty when nothing is known or the services contradict each other. */
    private fun possibleKinds(serviceKeys: Collection<String>): Set<String> =
        serviceKeys.mapNotNull { kindsOfService[it] }.reduceOrNull { a, b -> a intersect b }.orEmpty()

    /** The conditions of [deadline] under [service] that stay open; null when one surely fails. */
    private fun openConditions(
        deadline: RuleDeadline,
        service: String,
        kinds: Set<String>,
    ): List<RuleCondition>? {
        val all = deadline.conditions + deadline.services[service]?.conditions.orEmpty()
        val answers = all.associateWith { answer(it, kinds) }
        return if (answers.values.any { it == false }) null else answers.filterValues { it == null }.keys.toList()
    }

    /** True or false when every possible kind agrees, null when the fact is not known here. */
    private fun answer(
        condition: RuleCondition,
        kinds: Set<String>,
    ): Boolean? {
        if (condition.fact != ENTITY_KIND || kinds.isEmpty()) return null
        return kinds.map { (it == condition.value) == (condition.op == EQ) }.distinct().singleOrNull()
    }

    private companion object {
        const val ENTITY_KIND = "entity_kind"
        const val EQ = "eq"
    }
}
