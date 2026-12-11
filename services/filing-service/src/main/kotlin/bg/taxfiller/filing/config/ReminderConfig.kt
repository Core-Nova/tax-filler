package bg.taxfiller.filing.config

import bg.taxfiller.filing.client.EmailRequester
import bg.taxfiller.filing.client.NatsEmailRequester
import bg.taxfiller.filing.event.ReminderScheduler
import bg.taxfiller.filing.service.ReminderService
import bg.taxfiller.messaging.JetStreamCommandPublisher
import bg.taxfiller.messaging.NotifyContract
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.boot.context.properties.ConfigurationProperties
import org.springframework.boot.context.properties.EnableConfigurationProperties
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.scheduling.annotation.EnableScheduling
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
}

@Configuration
@EnableScheduling
@ConditionalOnProperty(prefix = "taxfiller.filing.reminders", name = ["scheduler-enabled"], havingValue = "true", matchIfMissing = true)
class ReminderSchedulingConfig {
    @Bean
    fun reminderScheduler(reminders: ReminderService): ReminderScheduler = ReminderScheduler(reminders)
}
