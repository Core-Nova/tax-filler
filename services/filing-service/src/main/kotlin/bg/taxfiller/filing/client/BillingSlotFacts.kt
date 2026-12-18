package bg.taxfiller.filing.client

import bg.taxfiller.contracts.billing.GetWorkspaceSlotFactsApi
import bg.taxfiller.contracts.billing.GetWorkspaceSlotFactsQuery
import bg.taxfiller.filing.model.SlotFactsSource
import bg.taxfiller.filing.model.SlotsUnavailableException
import bg.taxfiller.security.authz.SlotFacts
import org.springframework.http.converter.HttpMessageNotReadableException
import org.springframework.web.client.HttpClientErrorException
import org.springframework.web.client.HttpServerErrorException
import org.springframework.web.client.RestClientException
import java.util.UUID

/**
 * [SlotFactsSource] over billing-service's cached counter `GET /v1/workspaces/{id}/slots/{season}/facts?taxpayerId=`
 * (AC08; the generated [GetWorkspaceSlotFactsApi], F02), called with the caller's token (the custodian's). 200 gives
 * `used`, `limit` and `held`; any 4xx, and an answer that is empty or not of the contract's shape, is "no facts" (null); a
 * 5xx or no answer is [SlotsUnavailableException]. Ids and the year only leave filing.
 */
class BillingSlotFacts(
    private val billing: GetWorkspaceSlotFactsApi,
) : SlotFactsSource {
    override fun facts(
        workspaceId: UUID,
        season: Int,
        taxpayerId: UUID,
        bearerToken: String,
    ): SlotFacts? =
        try {
            val answer = billing.getWorkspaceSlotFacts(workspaceId, season, GetWorkspaceSlotFactsQuery(taxpayerId), bearerToken)
            SlotFacts(answer.used, answer.limit, answer.held ?: false)
        } catch (_: HttpClientErrorException) {
            null
        } catch (_: HttpServerErrorException) {
            throw SlotsUnavailableException()
        } catch (e: RestClientException) {
            // an empty or unreadable 200 is a plain RestClientException or one caused by the message reader; a transport failure is not
            val noAnswerOfShape = e.javaClass == RestClientException::class.java || e.cause is HttpMessageNotReadableException
            if (noAnswerOfShape) null else throw SlotsUnavailableException(e)
        }
}
