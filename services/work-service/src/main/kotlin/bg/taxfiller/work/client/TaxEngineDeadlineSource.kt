package bg.taxfiller.work.client

import bg.taxfiller.contracts.taxengine.Deadline
import bg.taxfiller.contracts.taxengine.GetDeadlinesApi
import bg.taxfiller.contracts.taxengine.Penalty
import bg.taxfiller.work.model.DeadlineSource
import bg.taxfiller.work.model.DeadlinesUnavailableException
import bg.taxfiller.work.model.RuleDeadline
import bg.taxfiller.work.model.RulePenalty
import org.springframework.web.client.HttpClientErrorException
import org.springframework.web.client.RestClientException

/**
 * [DeadlineSource] over tax-engine's `GET /v1/{country}/{year}/deadlines` (the generated [GetDeadlinesApi], call map
 * `work-deadlines`): the `deadlines.yaml` of the rule pack (AX11). A 404 (no year, no section) is no deadlines; any other
 * failure, an answer not of the contract's shape and a missing token included, is 503 `engine_unavailable`. A row without
 * a rule key is left out. The caller's token is forwarded. [country] is the firm product's jurisdiction
 * (`taxfiller.work.country`, CY05).
 */
class TaxEngineDeadlineSource(
    private val engine: GetDeadlinesApi,
    private val country: String,
) : DeadlineSource {
    override fun deadlines(
        year: Int,
        bearerToken: String?,
    ): List<RuleDeadline> {
        val token = bearerToken ?: throw DeadlinesUnavailableException()
        val answer =
            try {
                engine.getDeadlines(country, year, token)
            } catch (_: HttpClientErrorException.NotFound) {
                return emptyList()
            } catch (_: RestClientException) {
                throw DeadlinesUnavailableException()
            }
        val penalties = answer.penalties.map { penaltyOf(it, answer.currency) }.associateBy { it.key }
        return answer.deadlines.mapNotNull { deadlineOf(it, penalties) }
    }

    private fun penaltyOf(
        penalty: Penalty,
        currency: String,
    ): RulePenalty = RulePenalty(penalty.key, penalty.legalRef, penalty.max?.toBigDecimalOrNull(), currency, penalty.verify)

    private fun deadlineOf(
        deadline: Deadline,
        penalties: Map<String, RulePenalty>,
    ): RuleDeadline? =
        deadline.ruleKey.takeIf { it.isNotBlank() }?.let {
            RuleDeadline(it, deadline.serviceKeys.toSet(), deadline.period, deadline.due, penalties[deadline.penalty.orEmpty()])
        }
}
