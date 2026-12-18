package bg.taxfiller.conversation.config

import bg.taxfiller.conversation.event.ConversationEventConsumers
import bg.taxfiller.conversation.event.MemberEventsListener
import bg.taxfiller.conversation.event.PracticeEventsListener
import bg.taxfiller.conversation.event.WorkEventsListener
import bg.taxfiller.conversation.repository.AbsenceCoverStore
import bg.taxfiller.conversation.service.AccessEventsService
import bg.taxfiller.conversation.service.FeedbackJobEvents
import bg.taxfiller.conversation.service.FirmTransactions
import bg.taxfiller.conversation.service.MemberStatusService
import bg.taxfiller.messaging.ConsumerRunner
import bg.taxfiller.messaging.ConsumerSettings
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.FirmEvents
import bg.taxfiller.messaging.PracticeEvents
import bg.taxfiller.messaging.StreamSpec
import bg.taxfiller.messaging.WorkEvents
import bg.taxfiller.records.AbsenceProjection
import bg.taxfiller.records.AccessProjection
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

/** The listeners of identity's and practice's events (they always exist; tests call them). */
@Configuration
class EventListenersConfig {
    @Bean
    fun memberEventsListener(
        projection: AccessProjection,
        absences: AbsenceProjection,
        transactions: FirmTransactions,
        json: ObjectMapper,
    ): MemberEventsListener = MemberEventsListener(MemberStatusService(projection, absences, transactions), json)

    @Bean
    fun practiceEventsListener(
        projection: AccessProjection,
        transactions: FirmTransactions,
        json: ObjectMapper,
        leads: AbsenceCoverStore,
    ): PracticeEventsListener = PracticeEventsListener(AccessEventsService(projection, transactions, leads), json)

    @Bean
    fun workEventsListener(
        feedback: FeedbackJobEvents,
        json: ObjectMapper,
    ): WorkEventsListener = WorkEventsListener(feedback, json)
}

/** The durable consumers (asyncapi: `conversation-identity-member-joined`, `conversation-practice-client-access-changed`, ...). */
@Configuration
@ConditionalOnProperty(prefix = "taxfiller.conversation", name = ["consumers-enabled"], havingValue = "true", matchIfMissing = true)
class EventConsumerConfig {
    @Bean
    fun conversationEventConsumers(
        props: ConversationProperties,
        members: MemberEventsListener,
        practice: PracticeEventsListener,
        work: WorkEventsListener,
    ): ConversationEventConsumers {
        val identity = FirmEvents.streamSpec
        val practiceStream = PracticeEvents.streamSpec
        return ConversationEventConsumers(
            listOf(
                runner(props, identity, "conversation-identity-member-joined", FirmEvents.MEMBER_JOINED, members::onJoined),
                runner(props, identity, "conversation-identity-member-deactivated", FirmEvents.MEMBER_DEACTIVATED, members::onDeactivated),
                runner(props, identity, "conversation-identity-member-absence-set", FirmEvents.ABSENCE_SET, members::onAbsenceSet),
                runner(
                    props,
                    identity,
                    "conversation-identity-member-absence-removed",
                    FirmEvents.ABSENCE_REMOVED,
                    members::onAbsenceRemoved,
                ),
                runner(
                    props,
                    practiceStream,
                    "conversation-practice-client-access-changed",
                    PracticeEvents.CLIENT_ACCESS_CHANGED,
                    practice::onClientAccessChanged,
                ),
                runner(
                    props,
                    practiceStream,
                    "conversation-practice-portal-access-changed",
                    PracticeEvents.PORTAL_ACCESS_CHANGED,
                    practice::onPortalAccessChanged,
                ),
                runner(
                    props,
                    WorkEvents.streamSpec,
                    "conversation-work-job-status-changed",
                    WorkEvents.JOB_STATUS_CHANGED,
                    work::onJobStatusChanged,
                ),
            ),
        )
    }

    private fun runner(
        props: ConversationProperties,
        stream: StreamSpec,
        durable: String,
        subject: String,
        handler: (Event) -> Unit,
    ): ConsumerRunner =
        ConsumerRunner(props.natsUrl, "conversation-service-$durable", stream, ConsumerSettings(stream.name, durable, subject), handler)
}
