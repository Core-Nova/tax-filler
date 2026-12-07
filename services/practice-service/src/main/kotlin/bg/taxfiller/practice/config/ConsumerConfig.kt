package bg.taxfiller.practice.config

import bg.taxfiller.messaging.ConsumerRunner
import bg.taxfiller.messaging.ConsumerSettings
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.FirmEvents
import bg.taxfiller.practice.event.MemberEventConsumers
import bg.taxfiller.practice.event.MemberEventsListener
import bg.taxfiller.practice.service.FirmTransactions
import bg.taxfiller.practice.service.MemberStatusService
import bg.taxfiller.records.AccessProjection
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

/** identity's member events into the member projection (the listener always exists; tests call it directly). */
@Configuration
class MemberEventsConfig {
    @Bean
    fun memberEventsListener(
        projection: AccessProjection,
        transactions: FirmTransactions,
        json: ObjectMapper,
    ): MemberEventsListener = MemberEventsListener(MemberStatusService(projection, transactions), json)
}

/** The durable consumers (asyncapi: `practice-identity-member-joined`, `practice-identity-member-deactivated`). */
@Configuration
@ConditionalOnProperty(prefix = "taxfiller.practice", name = ["consumers-enabled"], havingValue = "true", matchIfMissing = true)
class MemberConsumerConfig {
    @Bean
    fun memberEventConsumers(
        props: PracticeProperties,
        listener: MemberEventsListener,
    ): MemberEventConsumers =
        MemberEventConsumers(
            listOf(
                runner(props, "practice-identity-member-joined", FirmEvents.MEMBER_JOINED, listener::onJoined),
                runner(props, "practice-identity-member-deactivated", FirmEvents.MEMBER_DEACTIVATED, listener::onDeactivated),
            ),
        )

    private fun runner(
        props: PracticeProperties,
        durable: String,
        subject: String,
        handler: (Event) -> Unit,
    ): ConsumerRunner =
        ConsumerRunner(
            props.natsUrl,
            "practice-service-$durable",
            FirmEvents.streamSpec,
            ConsumerSettings(FirmEvents.STREAM, durable, subject),
            handler,
        )
}
