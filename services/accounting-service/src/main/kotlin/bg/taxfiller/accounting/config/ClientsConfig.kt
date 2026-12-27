package bg.taxfiller.accounting.config

import bg.taxfiller.accounting.client.HttpEntityDirectory
import bg.taxfiller.accounting.client.HttpVatEngine
import bg.taxfiller.accounting.client.VatOperations
import bg.taxfiller.accounting.metrics.MicrometerAccountingMetrics
import bg.taxfiller.accounting.model.AccountingMetrics
import bg.taxfiller.accounting.model.BearerTokenSource
import bg.taxfiller.accounting.model.EntityDirectory
import bg.taxfiller.accounting.model.vat.VatEngine
import bg.taxfiller.contracts.practice.PracticeRestClient
import bg.taxfiller.contracts.taxengine.TaxEngineRestClient
import com.fasterxml.jackson.databind.ObjectMapper
import io.micrometer.core.instrument.MeterRegistry
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

/** The services this one asks (practice-service, tax-engine), through the generated clients, and what it counts. */
@Configuration
class ClientsConfig {
    @Bean
    fun accountingMetrics(registry: MeterRegistry): AccountingMetrics = MicrometerAccountingMetrics(registry)

    @Bean
    fun entityDirectory(
        props: AccountingProperties,
        tokens: BearerTokenSource,
    ): EntityDirectory = HttpEntityDirectory(PracticeRestClient(timedRestClient(props.practiceUrl, props.callTimeout)), tokens)

    @Bean
    fun vatEngine(
        props: AccountingProperties,
        tokens: BearerTokenSource,
        json: ObjectMapper,
        metrics: AccountingMetrics,
    ): VatEngine {
        val engine = TaxEngineRestClient(timedRestClient(props.engineUrl, props.callTimeout))
        return HttpVatEngine(VatOperations(engine, engine, engine, engine), tokens, props.country, json, metrics)
    }
}
