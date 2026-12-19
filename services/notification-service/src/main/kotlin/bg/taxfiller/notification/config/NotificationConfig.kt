package bg.taxfiller.notification.config

import bg.taxfiller.messaging.JetStreamCommandPublisher
import bg.taxfiller.messaging.NotifyContract
import bg.taxfiller.notification.client.DeliveryEventPublisher
import bg.taxfiller.notification.client.EmailSender
import bg.taxfiller.notification.client.LogOnlyEmailSender
import bg.taxfiller.notification.client.NatsDeliveryEventPublisher
import bg.taxfiller.notification.client.NoDeliveryEvents
import bg.taxfiller.notification.client.RecipientDirectory
import bg.taxfiller.notification.client.RetryingEmailSender
import bg.taxfiller.notification.client.Sleeper
import bg.taxfiller.notification.client.SmtpEmailSender
import bg.taxfiller.notification.event.EmailConsumerLifecycle
import bg.taxfiller.notification.event.EmailRequestedListener
import bg.taxfiller.notification.mapper.AdminTemplateMapper
import bg.taxfiller.notification.mapper.EmailRequestMapper
import bg.taxfiller.notification.mapper.MessageExportMapper
import bg.taxfiller.notification.mapper.TemplateSummaryMapper
import bg.taxfiller.notification.mapper.TemplateYamlMapper
import bg.taxfiller.notification.repository.ClasspathTemplateRepository
import bg.taxfiller.notification.repository.DigestRepository
import bg.taxfiller.notification.repository.EmailPreferenceRepository
import bg.taxfiller.notification.repository.JdbcMessageLogRepository
import bg.taxfiller.notification.repository.JdbcPreferenceExportRepository
import bg.taxfiller.notification.repository.MessageLogExportRepository
import bg.taxfiller.notification.repository.MessageLogRepository
import bg.taxfiller.notification.repository.PreferenceExportRepository
import bg.taxfiller.notification.repository.PreferenceRepository
import bg.taxfiller.notification.repository.TemplateRepository
import bg.taxfiller.notification.repository.TextPreferenceRepository
import bg.taxfiller.notification.service.AdminTemplateService
import bg.taxfiller.notification.service.DispatchEffects
import bg.taxfiller.notification.service.EmailComposer
import bg.taxfiller.notification.service.EmailDispatchService
import bg.taxfiller.notification.service.EmailSendPolicy
import bg.taxfiller.notification.service.MessageLogExportService
import bg.taxfiller.notification.service.ParamValidator
import bg.taxfiller.notification.service.PreferenceExportService
import bg.taxfiller.notification.service.TemplatePreviewService
import bg.taxfiller.notification.service.TemplateRenderer
import bg.taxfiller.notification.service.TestSendEffects
import bg.taxfiller.security.authz.CataloguePolicyDecider
import bg.taxfiller.security.authz.PolicyDecider
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.boot.context.properties.EnableConfigurationProperties
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.core.io.support.ResourcePatternResolver
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.mail.javamail.JavaMailSender
import java.time.Clock
import java.time.Duration

/** Wires interfaces to their implementations; the only place that knows which sender is in use. */
@Configuration
@EnableConfigurationProperties(NotificationProperties::class)
class NotificationConfig {
    @Bean
    fun clock(): Clock = Clock.systemUTC()

    /** The shared decision function (permission catalogue); libs/web builds the guard and the `@Requires` check on it. */
    @Bean
    fun policyDecider(): PolicyDecider = CataloguePolicyDecider()

    @Bean
    fun templateRepository(resolver: ResourcePatternResolver): TemplateRepository =
        ClasspathTemplateRepository(resolver, TemplateYamlMapper())

    @Bean
    fun paramValidator(props: NotificationProperties): ParamValidator =
        ParamValidator(props.allowedLinkHosts.map { it.lowercase() }.toSet())

    @Bean
    fun templateRenderer(templates: TemplateRepository): TemplateRenderer = TemplateRenderer(templates.layout())

    @Bean
    fun sleeper(): Sleeper = Sleeper { Thread.sleep(it) }

    @Bean
    fun emailSender(
        props: NotificationProperties,
        mailSender: JavaMailSender,
        sleeper: Sleeper,
    ): EmailSender =
        when (props.sender) {
            "log" -> LogOnlyEmailSender()
            else ->
                RetryingEmailSender(
                    SmtpEmailSender(mailSender, props.mailFrom),
                    props.retry.attempts,
                    Duration.ofMillis(props.retry.firstDelayMillis),
                    sleeper,
                )
        }

    @Bean
    fun messageLogRepository(jdbc: JdbcClient): JdbcMessageLogRepository = JdbcMessageLogRepository(jdbc)

    @Bean
    fun messageLogExportService(repository: MessageLogExportRepository): MessageLogExportService = MessageLogExportService(repository)

    @Bean
    fun preferenceExportRepository(jdbc: JdbcClient): PreferenceExportRepository = JdbcPreferenceExportRepository(jdbc)

    @Bean
    fun preferenceExportService(
        preferences: PreferenceRepository,
        emailPreferences: EmailPreferenceRepository,
        textPreferences: TextPreferenceRepository,
        digests: DigestRepository,
        perFirm: PreferenceExportRepository,
    ): PreferenceExportService = PreferenceExportService(preferences, emailPreferences, textPreferences, digests, perFirm)

    @Bean
    fun messageExportMapper(): MessageExportMapper = MessageExportMapper()

    @Bean
    fun emailComposer(
        templates: TemplateRepository,
        validator: ParamValidator,
        renderer: TemplateRenderer,
    ): EmailComposer = EmailComposer(templates, validator, renderer)

    @Bean
    fun dispatchEffects(
        sender: EmailSender,
        events: DeliveryEventPublisher,
        policy: EmailSendPolicy,
    ): DispatchEffects = DispatchEffects(sender, events, policy)

    @Bean
    fun emailDispatchService(
        composer: EmailComposer,
        messageLog: MessageLogRepository,
        clock: Clock,
        effects: DispatchEffects,
    ): EmailDispatchService = EmailDispatchService(composer, messageLog, clock, effects)

    /** Connects on first use, so the service starts (and tests run) without NATS. */
    @Bean(destroyMethod = "close")
    fun deliveryEventsConnection(props: NotificationProperties): JetStreamCommandPublisher =
        JetStreamCommandPublisher(props.nats.url, "notification-service-events", NotifyContract.streamSpec)

    /** Delivery results for the usage counters. */
    @Bean
    fun deliveryEventPublisher(
        props: NotificationProperties,
        @Qualifier("deliveryEventsConnection") connection: JetStreamCommandPublisher,
        json: ObjectMapper,
        clock: Clock,
    ): DeliveryEventPublisher = if (props.nats.enabled) NatsDeliveryEventPublisher(connection, json, clock) else NoDeliveryEvents()

    @Bean
    fun templatePreviewService(
        templates: TemplateRepository,
        validator: ParamValidator,
        renderer: TemplateRenderer,
    ): TemplatePreviewService = TemplatePreviewService(templates, validator, renderer)

    @Bean
    fun testSendEffects(
        directory: RecipientDirectory,
        sender: EmailSender,
        clock: Clock,
    ): TestSendEffects = TestSendEffects(directory, sender, clock)

    @Bean
    fun adminTemplateService(
        templates: TemplateRepository,
        validator: ParamValidator,
        renderer: TemplateRenderer,
        effects: TestSendEffects,
    ): AdminTemplateService = AdminTemplateService(templates, validator, renderer, effects)

    @Bean
    fun adminTemplateMapper(): AdminTemplateMapper = AdminTemplateMapper()

    @Bean
    fun templateSummaryMapper(): TemplateSummaryMapper = TemplateSummaryMapper()

    @Bean
    fun emailRequestedListener(
        json: ObjectMapper,
        service: EmailDispatchService,
    ): EmailRequestedListener = EmailRequestedListener(json, EmailRequestMapper(), service)

    @Bean
    fun emailConsumerLifecycle(
        props: NotificationProperties,
        listener: EmailRequestedListener,
    ): EmailConsumerLifecycle = EmailConsumerLifecycle(props.nats, listener)
}
