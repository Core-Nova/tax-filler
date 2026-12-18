package bg.taxfiller.billing.client

import bg.taxfiller.billing.model.EngagementFee
import bg.taxfiller.billing.model.EngagementFees
import bg.taxfiller.billing.model.PracticeUnavailableException
import bg.taxfiller.contracts.practice.EngagementData
import bg.taxfiller.contracts.practice.GetEngagementApi
import org.springframework.http.converter.HttpMessageNotReadableException
import org.springframework.web.client.HttpClientErrorException
import org.springframework.web.client.RestClientException
import java.util.UUID

/**
 * [EngagementFees] over practice-service's own read route (`GET /v1/engagements/{id}`; the generated [GetEngagementApi],
 * F02), with the caller's token forwarded, so practice decides with its own rules (404 for another firm or a restricted
 * client). 401, 403 and 404 mean not readable, and so does no token (practice would answer 401) and an answer that is
 * empty or not of the contract's shape; any other failure is 503 `practice_unavailable`. Only the fee and the service key
 * are kept.
 */
class HttpEngagementFees(
    private val practice: GetEngagementApi,
) : EngagementFees {
    override fun feeOf(
        engagementId: UUID,
        bearerToken: String?,
    ): EngagementFee? {
        if (bearerToken == null) return null
        val engagement =
            try {
                practice.getEngagement(engagementId, bearerToken)
            } catch (e: HttpClientErrorException) {
                if (e.statusCode.value() in REFUSED) return null
                throw PracticeUnavailableException()
            } catch (e: RestClientException) {
                val noAnswerOfShape = e.javaClass == RestClientException::class.java || e.cause is HttpMessageNotReadableException
                if (noAnswerOfShape) return null
                throw PracticeUnavailableException()
            }
        return feeIn(engagement.data)
    }

    private fun feeIn(data: EngagementData): EngagementFee? {
        val amount = data.fee.amount.toBigDecimalOrNull() ?: return null
        val currency = data.fee.currency.ifEmpty { return null }
        return EngagementFee(data.serviceKey, amount, currency)
    }

    private companion object {
        val REFUSED = setOf(401, 403, 404)
    }
}
