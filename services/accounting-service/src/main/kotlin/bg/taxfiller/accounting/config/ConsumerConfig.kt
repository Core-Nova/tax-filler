package bg.taxfiller.accounting.config

import bg.taxfiller.accounting.event.AccountingEventConsumers
import bg.taxfiller.accounting.event.MemberEventsListener
import bg.taxfiller.accounting.event.PracticeEventsListener
import bg.taxfiller.accounting.repository.ClientStatusStore
import bg.taxfiller.accounting.service.AccessEventsService
import bg.taxfiller.accounting.service.ClientStatusService
import bg.taxfiller.accounting.service.FirmTransactions
import bg.taxfiller.accounting.service.MemberStatusService
import bg.taxfiller.messaging.ConsumerRunner
import bg.taxfiller.messaging.ConsumerSettings
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.FirmEvents
import bg.taxfiller.messaging.PracticeEvents
import bg.taxfiller.messaging.StreamSpec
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
        transactions: FirmTransactions,
        json: ObjectMapper,
    ): MemberEventsListener = MemberEventsListener(MemberStatusService(projection, transactions), json)

    @Bean
    fun practiceEventsListener(
        projection: AccessProjection,
        transactions: FirmTransactions,
        statuses: ClientStatusStore,
        json: ObjectMapper,
    ): PracticeEventsListener =
        PracticeEventsListener(AccessEventsService(projection, transactions), ClientStatusService(statuses, transactions), json)
}

/**
 * The durable consumers (asyncapi: `accounting-identity-member-joined`, `accounting-practice-client-access-changed`,
 * `accounting-practice-client-status-changed`, ...).
 */
@Configuration
@ConditionalOnProperty(prefix = "taxfiller.accounting", name = ["consumers-enabled"], havingValue = "true", matchIfMissing = true)
class EventConsumerConfig {
    @Bean
    fun accountingEventConsumers(
        props: AccountingProperties,
        members: MemberEventsListener,
        practice: PracticeEventsListener,
    ): AccountingEventConsumers {
        val identity = FirmEvents.streamSpec
        val practiceStream = PracticeEvents.streamSpec
        return AccountingEventConsumers(
            listOf(
                runner(props, identity, "accounting-identity-member-joined", FirmEvents.MEMBER_JOINED, members::onJoined),
                runner(props, identity, "accounting-identity-member-deactivated", FirmEvents.MEMBER_DEACTIVATED, members::onDeactivated),
                runner(
                    props,
                    practiceStream,
                    "accounting-practice-client-access-changed",
                    PracticeEvents.CLIENT_ACCESS_CHANGED,
                    practice::onClientAccessChanged,
                ),
                runner(
                    props,
                    practiceStream,
                    "accounting-practice-client-status-changed",
                    PracticeEvents.CLIENT_STATUS_CHANGED,
                    practice::onClientStatusChanged,
                ),
                runner(
                    props,
                    practiceStream,
                    "accounting-practice-portal-access-changed",
                    PracticeEvents.PORTAL_ACCESS_CHANGED,
                    practice::onPortalAccessChanged,
                ),
            ),
        )
    }

    private fun runner(
        props: AccountingProperties,
        stream: StreamSpec,
        durable: String,
        subject: String,
        handler: (Event) -> Unit,
    ): ConsumerRunner =
        ConsumerRunner(props.natsUrl, "accounting-service-$durable", stream, ConsumerSettings(stream.name, durable, subject), handler)
}
