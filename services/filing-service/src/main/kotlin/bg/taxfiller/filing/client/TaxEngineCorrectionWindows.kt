package bg.taxfiller.filing.client

import bg.taxfiller.contracts.taxengine.GetDeadlinesApi
import bg.taxfiller.filing.model.CorrectionWindow
import bg.taxfiller.filing.model.CorrectionWindowSource
import bg.taxfiller.filing.model.EngineJurisdiction
import org.slf4j.LoggerFactory
import org.springframework.web.client.RestClientException

/**
 * [CorrectionWindowSource] over tax-engine's `GET /v1/{country}/{year}/deadlines` (`corrections`, PV20; the generated
 * [GetDeadlinesApi], F02), called with the caller's token. Rule pack data only: nothing of the user is sent. Any failure,
 * an answer not of the contract's shape included, is "no window" (the client then shows the conservative notice), logged
 * with the exception class only.
 */
class TaxEngineCorrectionWindows(
    private val engine: GetDeadlinesApi,
    private val returnRule: String,
) : CorrectionWindowSource {
    private val log = LoggerFactory.getLogger(TaxEngineCorrectionWindows::class.java)

    override fun windowOf(
        jurisdiction: EngineJurisdiction,
        bearerToken: String,
    ): CorrectionWindow? {
        val taxYear = jurisdiction.taxYear
        val answer =
            try {
                engine.getDeadlines(jurisdiction.country, taxYear, bearerToken)
            } catch (e: RestClientException) {
                log.warn("correction window of {} unavailable: {}", taxYear, e.javaClass.simpleName)
                return null
            }
        val row =
            answer.corrections?.firstOrNull { it.returnRule == returnRule && it.period == taxYear.toString() }
                ?: return null
        return CorrectionWindow(
            filingDeadline = row.filingDeadline,
            correctionLimit = row.correctionLimit,
            legalRef = row.legalRef,
            verify = row.verify,
        )
    }
}
