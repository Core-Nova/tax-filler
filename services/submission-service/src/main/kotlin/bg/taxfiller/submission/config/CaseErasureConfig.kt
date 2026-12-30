package bg.taxfiller.submission.config

import bg.taxfiller.messaging.CaseEvents
import bg.taxfiller.messaging.ConsumerRunner
import bg.taxfiller.messaging.ConsumerSettings
import bg.taxfiller.submission.event.CaseErasureConsumer
import bg.taxfiller.submission.event.CaseErasureEvents
import bg.taxfiller.submission.event.CaseErasureListener
import bg.taxfiller.submission.repository.CaseErasureRepository
import bg.taxfiller.submission.repository.JdbcCaseErasureRepository
import bg.taxfiller.submission.service.CaseErasureService
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.simple.JdbcClient

/** Wiring of the deletion of one return's prepared copies: repository, listener and a durable consumer per subject. */
@Configuration
class CaseErasureConfig {
    @Bean
    fun caseErasureRepository(jdbc: JdbcClient): CaseErasureRepository = JdbcCaseErasureRepository(jdbc)

    @Bean
    fun caseErasureListener(
        json: ObjectMapper,
        service: CaseErasureService,
    ): CaseErasureListener = CaseErasureListener(json, service)

    @Bean
    fun caseDeletedConsumer(
        props: SubmissionProperties,
        listener: CaseErasureListener,
    ): CaseErasureConsumer = consumer(props, listener, "case-deleted", CaseErasureEvents.CASE_DELETED)

    @Bean
    fun caseHealthDataErasedConsumer(
        props: SubmissionProperties,
        listener: CaseErasureListener,
    ): CaseErasureConsumer = consumer(props, listener, "case-health-data-erased", CaseErasureEvents.HEALTH_DATA_ERASED)

    private fun consumer(
        props: SubmissionProperties,
        listener: CaseErasureListener,
        name: String,
        subject: String,
    ): CaseErasureConsumer =
        CaseErasureConsumer(
            props.consumerEnabled,
            ConsumerRunner(
                props.natsUrl,
                "submission-service-$name",
                CaseEvents.streamSpec,
                ConsumerSettings(CaseEvents.STREAM, "${props.consumerPrefix}-$name", subject),
                listener::onEvent,
            ),
        )
}
