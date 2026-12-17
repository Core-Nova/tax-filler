package bg.taxfiller.filing.config

import bg.taxfiller.filing.FilingProperties
import bg.taxfiller.filing.client.CachedJurisdictions
import bg.taxfiller.filing.client.TaxEngineJurisdictions
import bg.taxfiller.filing.model.JurisdictionSource
import org.springframework.beans.factory.annotation.Value
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.web.client.RestClient
import java.time.Clock
import java.time.Duration

/**
 * The jurisdictions new cases may start in (CY09): tax-engine's pack registry (`GET /v1/jurisdictions`), kept per caller
 * for `taxfiller.filing.jurisdictions-ttl` (default 30 s). Replaces the old `supported-years` list.
 */
@Configuration
class JurisdictionConfig {
    @Bean
    fun jurisdictionSource(
        filing: FilingProperties,
        clock: Clock,
        @Value("\${taxfiller.filing.jurisdictions-ttl:30s}") ttl: Duration,
    ): JurisdictionSource = CachedJurisdictions(TaxEngineJurisdictions(RestClient.builder().baseUrl(filing.engineUrl).build()), clock, ttl)
}
