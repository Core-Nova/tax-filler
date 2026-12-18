package bg.taxfiller.filing.config

import bg.taxfiller.contracts.billing.BillingRestClient
import bg.taxfiller.filing.client.BillingSlotFacts
import bg.taxfiller.filing.model.SlotFactsSource
import org.springframework.boot.context.properties.ConfigurationProperties
import org.springframework.boot.context.properties.EnableConfigurationProperties
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.http.client.SimpleClientHttpRequestFactory
import org.springframework.web.client.RestClient
import java.time.Duration

/** `taxfiller.filing.slots`: where billing-service's client slots are read (AC06), and how long a call may take. */
@ConfigurationProperties("taxfiller.filing.slots")
data class SlotProperties(
    val billingUrl: String = "http://localhost:8096",
    val timeout: Duration = Duration.ofSeconds(3),
)

/** A custodian's new case needs the workspace's slots for the season (decision condition `slotAvailable`, AC06). */
@Configuration
@EnableConfigurationProperties(SlotProperties::class)
class SlotConfig {
    @Bean
    fun slotFactsSource(props: SlotProperties): SlotFactsSource {
        val requests =
            SimpleClientHttpRequestFactory().apply {
                setConnectTimeout(props.timeout)
                setReadTimeout(props.timeout)
            }
        val http =
            RestClient
                .builder()
                .baseUrl(props.billingUrl)
                .requestFactory(requests)
                .build()
        return BillingSlotFacts(BillingRestClient(http))
    }
}
