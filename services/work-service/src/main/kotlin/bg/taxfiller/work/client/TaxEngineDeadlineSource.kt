package bg.taxfiller.work.client

import bg.taxfiller.contracts.taxengine.Deadline
import bg.taxfiller.contracts.taxengine.DeadlineCondition
import bg.taxfiller.contracts.taxengine.Deadlines
import bg.taxfiller.contracts.taxengine.GetDeadlinesApi
import bg.taxfiller.contracts.taxengine.Obligation
import bg.taxfiller.contracts.taxengine.Penalty
import bg.taxfiller.security.service.ClientCredentialsTokens
import bg.taxfiller.security.service.ServiceTokenUnavailableException
import bg.taxfiller.work.model.DeadlineSource
import bg.taxfiller.work.model.DeadlinesUnavailableException
import bg.taxfiller.work.model.RuleCondition
import bg.taxfiller.work.model.RuleDeadline
import bg.taxfiller.work.model.RulePenalty
import bg.taxfiller.work.model.ServiceTerms
import org.springframework.web.client.HttpClientErrorException
import org.springframework.web.client.RestClientException
import java.math.BigDecimal
import java.time.LocalDate

/**
 * [DeadlineSource] over tax-engine's `GET /v1/{country}/{year}/deadlines` (the generated [GetDeadlinesApi], call map
 * `work-deadlines`): the `deadlines.yaml` of the rule pack (AX11). A 404 (no year, no section) is no deadlines; any other
 * failure, an answer not of the contract's shape and a missing token included, is 503 `engine_unavailable`. A row without
 * a rule key is left out. The caller's token is forwarded; without one (AF59, a personal return job made from
 * `practice.proposal.signed.v1`) the service's own token is used (call map `work-deadlines-service`). [country] is the
 * firm product's jurisdiction (`taxfiller.work.country`, CY05).
 */
class TaxEngineDeadlineSource(
    private val engine: GetDeadlinesApi,
    private val country: String,
    /** AF59: work-service's own token (scope `deadlines:read`) for a call no person makes (a job made from an event); null: none. */
    private val serviceTokens: ClientCredentialsTokens? = null,
) : DeadlineSource {
    override fun deadlines(
        year: Int,
        bearerToken: String?,
    ): List<RuleDeadline> {
        val token = bearerToken ?: serviceToken()
        val answer =
            try {
                engine.getDeadlines(country, year, token)
            } catch (_: HttpClientErrorException.NotFound) {
                return emptyList()
            } catch (_: RestClientException) {
                throw DeadlinesUnavailableException()
            }
        val penalties = answer.penalties.associateBy { it.key }
        return answer.deadlines.filter { it.ruleKey.isNotBlank() }.map { deadlineOf(it, answer, penalties[it.penalty.orEmpty()]) }
    }

    private fun serviceToken(): String {
        val tokens = serviceTokens ?: throw DeadlinesUnavailableException()
        return try {
            tokens.token()
        } catch (_: ServiceTokenUnavailableException) {
            throw DeadlinesUnavailableException()
        }
    }

    /**
     * The fine for missing [due]: of the amounts apart by date (TX02) the highest one in force the day after it that the
     * entity itself pays; none in force is no amount, never the one of another year. An older pack has one range.
     */
    private fun penaltyOf(
        penalty: Penalty,
        currency: String,
        due: LocalDate,
    ): RulePenalty {
        val amounts = penalty.amounts.orEmpty()
        val breach = due.plusDays(1)
        val row =
            amounts
                .filter { it.who == null && (it.validFrom ?: breach) <= breach && (it.validTo ?: breach) >= breach }
                .maxByOrNull { it.max?.toBigDecimalOrNull() ?: BigDecimal.ZERO }
        val max = if (amounts.isEmpty()) penalty.max else row?.max
        return RulePenalty(penalty.key, penalty.legalRef, max?.toBigDecimalOrNull(), currency, row?.verify ?: penalty.verify)
    }

    private fun deadlineOf(
        deadline: Deadline,
        answer: Deadlines,
        penalty: Penalty?,
    ): RuleDeadline {
        val lastDay = deadline.effectiveDue ?: deadline.due
        return RuleDeadline(
            ruleKey = deadline.ruleKey,
            serviceKeys = deadline.serviceKeys.toSet(),
            period = deadline.period,
            due = lastDay,
            penalty = penalty?.let { penaltyOf(it, answer.currency, lastDay) },
            conditions = deadline.conditions.orEmpty().map(::conditionOf),
            optional = deadline.optional == true,
            once = deadline.once == true,
            services = if (deadline.conditions == null) emptyMap() else termsOf(deadline.ruleKey, answer.obligations),
            statutoryDue = deadline.due,
            title = listOf("bg", "en").firstNotNullOfOrNull { deadline.title[it]?.takeIf(String::isNotBlank) },
        )
    }

    /** By service what narrows [ruleKey]; asked only of a pack that sends `conditions` (TX02). */
    private fun termsOf(
        ruleKey: String,
        obligations: List<Obligation>,
    ): Map<String, ServiceTerms> =
        obligations.filter { ruleKey in it.deadlines }.associate { o ->
            val extra =
                o.conditions
                    .orEmpty()
                    .filter { it.deadline == ruleKey }
                    .flatMap { it.conditions }
            o.serviceKey to ServiceTerms(o.entityKinds.toSet(), extra.map(::conditionOf))
        }

    private fun conditionOf(c: DeadlineCondition): RuleCondition = RuleCondition(c.fact, c.op, c.value)
}
