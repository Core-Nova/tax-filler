package bg.taxfiller.filing.client

import bg.taxfiller.contracts.billing.MarkPlanPerformedApi
import bg.taxfiller.filing.model.PlanPerformanceRecorder
import bg.taxfiller.filing.model.PlanPerformanceUnavailableException
import bg.taxfiller.security.service.ClientCredentialsTokens
import bg.taxfiller.security.service.ServiceTokenUnavailableException
import org.springframework.web.client.RestClientException
import java.util.UUID

/**
 * [PlanPerformanceRecorder] over billing-service's `POST /v1/internal/accounts/{accountId}/plan-purchases/{id}/performance`
 * (the generated [MarkPlanPerformedApi], F02, V37), with filing-service's own client token for the scope
 * `plan-performance:write` ([token]; `aud` billing-service only, P06). Ids only leave filing; any failure is
 * [PlanPerformanceUnavailableException].
 */
class BillingPlanPerformance(
    private val billing: MarkPlanPerformedApi,
    private val token: () -> String,
) : PlanPerformanceRecorder {
    override fun markPerformed(
        accountId: UUID,
        purchaseId: UUID,
    ): Boolean =
        try {
            billing.markPlanPerformed(accountId, purchaseId, token()).withdrawalRightEnded
        } catch (e: RestClientException) {
            throw PlanPerformanceUnavailableException("billing_${e.javaClass.simpleName}", e)
        }

    companion object {
        /** The token of [tokens] (cached and refreshed); a token that cannot be had is [PlanPerformanceUnavailableException]. */
        fun tokenOf(tokens: ClientCredentialsTokens): () -> String =
            {
                try {
                    tokens.token()
                } catch (e: ServiceTokenUnavailableException) {
                    throw PlanPerformanceUnavailableException(e.reason, e)
                }
            }
    }
}
