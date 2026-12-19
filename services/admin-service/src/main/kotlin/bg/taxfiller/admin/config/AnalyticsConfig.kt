package bg.taxfiller.admin.config

import bg.taxfiller.admin.client.UmamiAnalyticsClient
import bg.taxfiller.admin.client.UmamiSettings
import bg.taxfiller.admin.model.ProductAnalyticsSource
import bg.taxfiller.admin.service.AnalyticsFlags
import bg.taxfiller.admin.service.ProductAnalyticsService
import bg.taxfiller.admin.service.RouteTemplateFilter
import bg.taxfiller.flags.provider.TaxfillerFlagProvider
import bg.taxfiller.flags.store.FlagSnapshotStore
import com.fasterxml.jackson.databind.ObjectMapper
import dev.openfeature.sdk.ImmutableContext
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import java.net.http.HttpClient
import java.time.Clock

/** [AnalyticsFlags] through the shared OpenFeature provider of libs/flags; the flag is global, so no targeting key. */
class OpenFeatureAnalyticsFlags(
    private val provider: TaxfillerFlagProvider,
) : AnalyticsFlags {
    override fun productAnalyticsOn(): Boolean =
        provider.getBooleanEvaluation(AnalyticsFlags.PRODUCT_ANALYTICS, false, ImmutableContext()).value
}

/** Product analytics for the Usage screen (OP03): the Umami client, the flag and the service that combines them. */
@Configuration
class AnalyticsConfig {
    @Bean
    fun analyticsFlags(store: FlagSnapshotStore): AnalyticsFlags = OpenFeatureAnalyticsFlags(TaxfillerFlagProvider(store))

    /** Unconfigured (empty url or website id), the client reports `configured = false` and is never called. */
    @Bean
    fun productAnalyticsSource(
        props: AdminProperties,
        json: ObjectMapper,
    ): ProductAnalyticsSource {
        val a = props.analytics
        val http =
            HttpClient
                .newBuilder()
                .connectTimeout(a.timeout)
                .followRedirects(HttpClient.Redirect.NEVER)
                .build()
        return UmamiAnalyticsClient(UmamiSettings(a.url, a.websiteId, a.username, a.password, a.timeout), http, json)
    }

    @Bean
    fun productAnalyticsService(
        source: ProductAnalyticsSource,
        flags: AnalyticsFlags,
        clock: Clock,
    ): ProductAnalyticsService = ProductAnalyticsService(source, flags, RouteTemplateFilter(), clock)
}
