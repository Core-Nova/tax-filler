package bg.taxfiller.filing.config

import bg.taxfiller.filing.client.EngineUnavailableException
import bg.taxfiller.filing.client.IdentityFirmGrants
import bg.taxfiller.filing.event.JobStatusChangedConsumer
import bg.taxfiller.filing.event.JobStatusChangedListener
import bg.taxfiller.filing.event.PortalAccessChangedConsumer
import bg.taxfiller.filing.event.PortalAccessChangedListener
import bg.taxfiller.filing.model.FirmGrantSource
import bg.taxfiller.filing.model.RulesTokenSource
import bg.taxfiller.filing.service.FiledNoticeService
import bg.taxfiller.filing.service.PortalContactService
import bg.taxfiller.messaging.ConsumerRunner
import bg.taxfiller.messaging.ConsumerSettings
import bg.taxfiller.messaging.PracticeEvents
import bg.taxfiller.messaging.WorkEvents
import bg.taxfiller.security.service.ClientCredentialsTokens
import bg.taxfiller.security.service.HttpTokenEndpoint
import bg.taxfiller.security.service.ServiceClientCredentials
import bg.taxfiller.security.service.ServiceTokenUnavailableException
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.boot.context.properties.ConfigurationProperties
import org.springframework.boot.context.properties.EnableConfigurationProperties
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.http.client.SimpleClientHttpRequestFactory
import org.springframework.web.client.RestClient
import java.time.Clock
import java.time.Duration

/**
 * `taxfiller.filing.questionnaire` (AF57, AF60): where identity-service's grants are read with the taxpayer's token, and
 * filing-service's own client for tax-engine's required-documents rules when work-service asks (scope [engineScope], the
 * same client and secret as the reminders; a blank URL or secret: such a call is 503 `engine_unavailable`).
 */
@ConfigurationProperties("taxfiller.filing.questionnaire")
data class QuestionnaireProperties(
    val identityUrl: String = "http://localhost:8081",
    val timeout: Duration = Duration.ofSeconds(3),
    val tokenUrl: String = "",
    val clientId: String = "taxfiller-filing-service",
    val clientSecret: String = "",
    val engineScope: String = "documents:rules",
)

/** Wiring of the firm client's questionnaire and return summary (AF57, AF60). */
@Configuration
@EnableConfigurationProperties(QuestionnaireProperties::class)
class QuestionnaireConfig {
    @Bean
    fun firmGrantSource(
        props: QuestionnaireProperties,
        clock: Clock,
    ): FirmGrantSource {
        val requests =
            SimpleClientHttpRequestFactory().apply {
                setConnectTimeout(props.timeout)
                setReadTimeout(props.timeout)
            }
        return IdentityFirmGrants(
            RestClient
                .builder()
                .baseUrl(props.identityUrl)
                .requestFactory(requests)
                .build(),
            clock,
        )
    }

    @Bean
    fun rulesTokenSource(
        props: QuestionnaireProperties,
        clock: Clock,
    ): RulesTokenSource {
        if (props.tokenUrl.isBlank() || props.clientSecret.isBlank()) return RulesTokenSource { throw EngineUnavailableException() }
        val tokens =
            ClientCredentialsTokens(
                HttpTokenEndpoint(props.tokenUrl),
                ServiceClientCredentials(props.clientId, props.clientSecret),
                props.engineScope,
                clock,
            )
        return RulesTokenSource {
            try {
                tokens.token()
            } catch (e: ServiceTokenUnavailableException) {
                throw EngineUnavailableException(e)
            }
        }
    }

    @Bean
    fun jobStatusChangedListener(
        json: ObjectMapper,
        service: FiledNoticeService,
    ): JobStatusChangedListener = JobStatusChangedListener(json, service)

    @Bean
    fun jobStatusChangedConsumer(
        props: FilingProperties,
        listener: JobStatusChangedListener,
    ): JobStatusChangedConsumer =
        JobStatusChangedConsumer(
            props.consumerEnabled,
            ConsumerRunner(
                props.natsUrl,
                "filing-service-work-jobs",
                WorkEvents.streamSpec,
                ConsumerSettings(WorkEvents.STREAM, "${props.consumerPrefix}-work-job-status-changed", WorkEvents.JOB_STATUS_CHANGED),
                listener::onEvent,
            ),
        )

    @Bean
    fun portalAccessChangedListener(
        json: ObjectMapper,
        service: PortalContactService,
    ): PortalAccessChangedListener = PortalAccessChangedListener(json, service)

    @Bean
    fun portalAccessChangedConsumer(
        props: FilingProperties,
        listener: PortalAccessChangedListener,
    ): PortalAccessChangedConsumer =
        PortalAccessChangedConsumer(
            props.consumerEnabled,
            ConsumerRunner(
                props.natsUrl,
                "filing-service-practice-portal-access",
                PracticeEvents.streamSpec,
                ConsumerSettings(
                    PracticeEvents.STREAM,
                    "${props.consumerPrefix}-practice-portal-access",
                    PracticeEvents.PORTAL_ACCESS_CHANGED,
                ),
                listener::onEvent,
            ),
        )
}
