package bg.taxfiller.filing.client

import bg.taxfiller.contracts.billing.MarkPlanPerformedApi
import bg.taxfiller.contracts.billing.MarkPlansPerformedForReturnApi
import bg.taxfiller.contracts.billing.PreparedReturnInput
import bg.taxfiller.filing.model.PlanPerformanceRecorder
import bg.taxfiller.filing.model.PlanPerformanceUnavailableException
import bg.taxfiller.filing.model.PreparedReturn
import bg.taxfiller.security.service.ClientCredentialsTokens
import bg.taxfiller.security.service.ServiceTokenUnavailableException
import org.springframework.http.HttpStatus
import org.springframework.web.client.HttpClientErrorException
import org.springframework.web.client.RestClientException
import java.util.UUID

/**
 * [PlanPerformanceRecorder] over billing-service's `POST /v1/internal/accounts/{accountId}/plan-purchases/{id}/performance`
 * (the generated [MarkPlanPerformedApi], F02, V37) and `POST /v1/internal/accounts/{accountId}/plan-purchases/performance`
 * (the generated [MarkPlansPerformedForReturnApi], V40), with filing-service's own client token for the scope
 * `plan-performance:write` ([token]; `aud` billing-service only, P06). Ids, the year, the country and a time only leave
 * filing; any failure is [PlanPerformanceUnavailableException] (not retryable when billing refused with a 4xx other
 * than 401, 403 and 429).
 */
class BillingPlanPerformance(
    private val single: MarkPlanPerformedApi,
    private val covering: MarkPlansPerformedForReturnApi,
    private val token: () -> String,
) : PlanPerformanceRecorder {
    override fun markPerformed(
        accountId: UUID,
        purchaseId: UUID,
    ): Boolean =
        call {
            single.markPlanPerformed(accountId, purchaseId, token()).withdrawalRightEnded
        }

    override fun markCovering(prepared: PreparedReturn): Int =
        call {
            val input = PreparedReturnInput(prepared.taxYear, prepared.country, prepared.preparedAt)
            covering.markPlansPerformedForReturn(prepared.accountId, input, token()).items.size
        }

    private fun <T> call(block: () -> T): T =
        try {
            block()
        } catch (e: HttpClientErrorException) {
            val retryable = e.statusCode.value() in RETRYABLE_4XX
            throw PlanPerformanceUnavailableException("billing_${e.statusCode.value()}", e, retryable)
        } catch (e: RestClientException) {
            throw PlanPerformanceUnavailableException("billing_${e.javaClass.simpleName}", e)
        }

    companion object {
        /** A refused token or scope (a set-up fault that a fix makes pass) and too many requests are worth sending again. */
        private val RETRYABLE_4XX =
            setOf(HttpStatus.UNAUTHORIZED.value(), HttpStatus.FORBIDDEN.value(), HttpStatus.TOO_MANY_REQUESTS.value())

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
