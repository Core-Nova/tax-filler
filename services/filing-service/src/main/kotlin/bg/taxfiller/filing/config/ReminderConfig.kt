package bg.taxfiller.filing.config

import bg.taxfiller.contracts.taxengine.TaxEngineRestClient
import bg.taxfiller.filing.client.EmailRequester
import bg.taxfiller.filing.client.IdentityServiceTokens
import bg.taxfiller.filing.client.NatsEmailRequester
import bg.taxfiller.filing.client.NoServiceToken
import bg.taxfiller.filing.client.TaxEngineDeadlineSource
import bg.taxfiller.filing.event.ReminderScheduler
import bg.taxfiller.filing.model.DeadlineSource
import bg.taxfiller.filing.model.ServiceTokenSource
import bg.taxfiller.filing.service.DeadlineReminderService
import bg.taxfiller.filing.service.ReminderService
import bg.taxfiller.messaging.JetStreamCommandPublisher
import bg.taxfiller.messaging.NotifyContract
import bg.taxfiller.security.Scopes
import bg.taxfiller.security.service.ClientCredentialsTokens
import bg.taxfiller.security.service.HttpTokenEndpoint
import bg.taxfiller.security.service.ServiceClientCredentials
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.boot.context.properties.ConfigurationProperties
import org.springframework.boot.context.properties.EnableConfigurationProperties
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.scheduling.annotation.EnableScheduling
import org.springframework.web.client.RestClient
import java.time.Clock
import java.time.Duration

/**
 * `taxfiller.filing.reminders`: off by default. A mail links to [publicBaseUrl] plus [documentPath] or [returnPath];
 * the first unfinished-return reminder goes after [firstAfter] without a change to the case, the second after
 * [secondAfter]; a case idle longer than [giveUpAfter] is left alone.
 */
@ConfigurationProperties("taxfiller.filing.reminders")
data class ReminderProperties(
    val enabled: Boolean = false,
    val publicBaseUrl: String = "http://localhost:8082",
    val documentPath: String = "/documents",
    val returnPath: String = "/return",
    val locale: String = "bg",
    val documentGapHours: Long = 1,
    val firstAfter: Duration = Duration.ofDays(3),
    val secondAfter: Duration = Duration.ofDays(10),
    val giveUpAfter: Duration = Duration.ofDays(30),
    val batchSize: Int = 200,
    val sweepIntervalMs: Long = 3_600_000,
    val schedulerEnabled: Boolean = true,
    /** The flag `email.deadline_reminders`: reminders before the filing deadline (O07). Also needs [enabled]. */
    val deadlineEnabled: Boolean = false,
    /** Days before the deadline at which a reminder goes out; the nearest one already reached is sent. */
    val deadlineOffsetsDays: List<Int> = listOf(30, 7, 1),
    /** The rule of tax-engine's deadlines whose date is the filing deadline of the annual return. */
    val deadlineRuleKey: String = "annual_personal_return",
    val deadlineZone: String = "Europe/Sofia",
    val deadlineWindowFromHour: Int = 8,
    val deadlineWindowToHour: Int = 20,
    /**
     * filing-service's own client for tax-engine (client credentials, P06: scope `deadlines:read`, so the token names
     * tax-engine only); a blank URL or secret: no deadline, so no reminder.
     */
    val engineTokenUrl: String = "",
    val engineClientId: String = "taxfiller-filing-service",
    val engineClientSecret: String = "",
    val engineScope: String = Scopes.DEADLINES_READ,
)

@Configuration
@EnableConfigurationProperties(ReminderProperties::class)
class ReminderConfig {
    @Bean(destroyMethod = "close")
    fun notifyPublisher(props: bg.taxfiller.filing.FilingProperties): JetStreamCommandPublisher =
        JetStreamCommandPublisher(props.natsUrl, "filing-service-notify", NotifyContract.streamSpec)

    @Bean
    fun emailRequester(
        notifyPublisher: JetStreamCommandPublisher,
        json: ObjectMapper,
    ): EmailRequester = NatsEmailRequester(notifyPublisher, json)

    @Bean
    fun serviceTokenSource(
        props: ReminderProperties,
        clock: Clock,
    ): ServiceTokenSource =
        if (props.engineTokenUrl.isBlank() || props.engineClientSecret.isBlank()) {
            NoServiceToken()
        } else {
            IdentityServiceTokens(
                ClientCredentialsTokens(
                    HttpTokenEndpoint(props.engineTokenUrl),
                    ServiceClientCredentials(props.engineClientId, props.engineClientSecret),
                    props.engineScope,
                    clock,
                ),
            )
        }

    @Bean
    fun deadlineSource(
        filing: bg.taxfiller.filing.FilingProperties,
        props: ReminderProperties,
        tokens: ServiceTokenSource,
    ): DeadlineSource =
        TaxEngineDeadlineSource(
            TaxEngineRestClient(RestClient.builder().baseUrl(filing.engineUrl).build()),
            tokens,
            props.deadlineRuleKey,
            filing.country,
        )
}

@Configuration
@EnableScheduling
@ConditionalOnProperty(prefix = "taxfiller.filing.reminders", name = ["scheduler-enabled"], havingValue = "true", matchIfMissing = true)
class ReminderSchedulingConfig {
    @Bean
    fun reminderScheduler(
        reminders: ReminderService,
        deadlineReminders: DeadlineReminderService,
    ): ReminderScheduler = ReminderScheduler(reminders, deadlineReminders)
}
