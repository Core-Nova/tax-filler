package bg.taxfiller.accounting.config

import bg.taxfiller.accounting.client.EngineCalls
import bg.taxfiller.accounting.client.HttpAssetTaxCaps
import bg.taxfiller.accounting.client.HttpCorporateEngine
import bg.taxfiller.accounting.client.HttpEntityDirectory
import bg.taxfiller.accounting.client.HttpPayrollEngine
import bg.taxfiller.accounting.client.HttpVatEngine
import bg.taxfiller.accounting.client.PayrollOperations
import bg.taxfiller.accounting.client.VatOperations
import bg.taxfiller.accounting.mapper.corporate.CorporateEngineMapper
import bg.taxfiller.accounting.metrics.MicrometerAccountingMetrics
import bg.taxfiller.accounting.model.AccountingMetrics
import bg.taxfiller.accounting.model.BearerTokenSource
import bg.taxfiller.accounting.model.EntityDirectory
import bg.taxfiller.accounting.model.books.AssetTaxCaps
import bg.taxfiller.accounting.model.corporate.CorporateEngine
import bg.taxfiller.accounting.model.payroll.PayrollEngine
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
        json: ObjectMapper,
    ): EntityDirectory = HttpEntityDirectory(PracticeRestClient(timedRestClient(props.practiceUrl, props.callTimeout, json)), tokens)

    @Bean
    fun payrollEngine(
        props: AccountingProperties,
        tokens: BearerTokenSource,
        json: ObjectMapper,
        metrics: AccountingMetrics,
    ): PayrollEngine {
        val engine = TaxEngineRestClient(timedRestClient(props.engineUrl, props.callTimeout, json))
        val calls = EngineCalls(tokens, json, metrics)
        return HttpPayrollEngine(PayrollOperations(engine, engine, engine, engine), calls, props.country)
    }

    @Bean
    fun corporateEngine(
        props: AccountingProperties,
        tokens: BearerTokenSource,
        json: ObjectMapper,
        metrics: AccountingMetrics,
    ): CorporateEngine {
        val engine = TaxEngineRestClient(timedRestClient(props.engineUrl, props.callTimeout, json))
        return HttpCorporateEngine(engine, EngineCalls(tokens, json, metrics), CorporateEngineMapper(json), props.country)
    }

    @Bean
    fun assetTaxCaps(
        props: AccountingProperties,
        tokens: BearerTokenSource,
        json: ObjectMapper,
        metrics: AccountingMetrics,
    ): AssetTaxCaps {
        val engine = TaxEngineRestClient(timedRestClient(props.engineUrl, props.callTimeout, json))
        return HttpAssetTaxCaps(engine, EngineCalls(tokens, json, metrics), props.country)
    }

    @Bean
    fun vatEngine(
        props: AccountingProperties,
        tokens: BearerTokenSource,
        json: ObjectMapper,
        metrics: AccountingMetrics,
    ): VatEngine {
        val engine = TaxEngineRestClient(timedRestClient(props.engineUrl, props.callTimeout, json))
        return HttpVatEngine(VatOperations(engine, engine, engine, engine), tokens, props.country, json, metrics)
    }
}
