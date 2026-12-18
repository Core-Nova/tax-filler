package bg.taxfiller.filing.config

import bg.taxfiller.contracts.taxengine.TaxEngineRestClient
import bg.taxfiller.filing.FilingProperties
import bg.taxfiller.filing.client.TaxEngineCorrectionWindows
import bg.taxfiller.filing.model.CorrectionWindowSource
import org.springframework.beans.factory.annotation.Value
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.web.client.RestClient

/**
 * Corrective returns (PV20): the correction window comes from tax-engine's rule pack, for the return rule
 * `taxfiller.filing.correction-rule-key` (default the annual return under чл. 50 ЗДДФЛ).
 */
@Configuration
class CorrectionConfig {
    @Bean
    fun correctionWindowSource(
        filing: FilingProperties,
        @Value("\${taxfiller.filing.correction-rule-key:annual_personal_return}") ruleKey: String,
    ): CorrectionWindowSource =
        TaxEngineCorrectionWindows(TaxEngineRestClient(RestClient.builder().baseUrl(filing.engineUrl).build()), ruleKey)
}
