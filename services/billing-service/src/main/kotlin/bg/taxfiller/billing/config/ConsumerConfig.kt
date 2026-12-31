package bg.taxfiller.billing.config

import bg.taxfiller.billing.event.AccountEventsListener
import bg.taxfiller.billing.event.BillingEventConsumers
import bg.taxfiller.billing.event.CaseEventsListener
import bg.taxfiller.billing.event.MemberEventsListener
import bg.taxfiller.billing.event.PracticeEventsListener
import bg.taxfiller.billing.event.StatementEventsListener
import bg.taxfiller.billing.model.StatementMatching
import bg.taxfiller.billing.service.AccessEventsService
import bg.taxfiller.billing.service.FirmTransactions
import bg.taxfiller.billing.service.MemberStatusService
import bg.taxfiller.billing.service.SlotService
import bg.taxfiller.messaging.CaseEvents
import bg.taxfiller.messaging.ConsumerRunner
import bg.taxfiller.messaging.ConsumerSettings
import bg.taxfiller.messaging.DocumentEvents
import bg.taxfiller.messaging.ErasureEvents
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.FirmEvents
import bg.taxfiller.messaging.IdentityEvents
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
        json: ObjectMapper,
    ): PracticeEventsListener = PracticeEventsListener(AccessEventsService(projection, transactions), json)
}

/** filing's case events into the client slots (AC08); like the other listeners it always exists. */
@Configuration
class SlotListenerConfig {
    @Bean
    fun caseEventsListener(
        slots: SlotService,
        json: ObjectMapper,
    ): CaseEventsListener = CaseEventsListener(slots, json)
}

/** The durable consumers (asyncapi: `billing-identity-member-joined`, `billing-practice-client-access-changed`, `billing-filing-case-created`, ...). */
@Configuration
@ConditionalOnProperty(prefix = "taxfiller.billing", name = ["consumers-enabled"], havingValue = "true", matchIfMissing = true)
class EventConsumerConfig {
    @Bean
    @Suppress("LongParameterList") // wiring: every collaborator is a bean
    fun billingEventConsumers(
        props: BillingProperties,
        members: MemberEventsListener,
        practice: PracticeEventsListener,
        cases: CaseEventsListener,
        statements: StatementEventsListener,
        accounts: AccountEventsListener,
    ): BillingEventConsumers {
        val identity = FirmEvents.streamSpec
        val practiceStream = PracticeEvents.streamSpec
        return BillingEventConsumers(
            listOf(
                runner(props, identity, "billing-identity-member-joined", FirmEvents.MEMBER_JOINED, members::onJoined),
                runner(props, identity, "billing-identity-member-deactivated", FirmEvents.MEMBER_DEACTIVATED, members::onDeactivated),
                runner(
                    props,
                    practiceStream,
                    "billing-practice-client-access-changed",
                    PracticeEvents.CLIENT_ACCESS_CHANGED,
                    practice::onClientAccessChanged,
                ),
                runner(
                    props,
                    practiceStream,
                    "billing-practice-portal-access-changed",
                    PracticeEvents.PORTAL_ACCESS_CHANGED,
                    practice::onPortalAccessChanged,
                ),
                runner(props, IdentityEvents.streamSpec, "billing-user-deleted", ErasureEvents.USER_DELETED, accounts::onDeleted),
                runner(props, CaseEvents.streamSpec, "billing-filing-case-created", CaseEvents.CREATED, cases::onCreated),
                runner(props, CaseEvents.streamSpec, "billing-filing-case-prepared", CaseEvents.PREPARED, cases::onPrepared),
                runner(props, CaseEvents.streamSpec, "billing-filing-case-deleted", CaseEvents.DELETED, cases::onDeleted),
                runner(
                    props,
                    DocumentEvents.streamSpec,
                    "billing-document-statement-imported",
                    StatementMatching.SUBJECT,
                    statements::onStatementImported,
                ),
            ),
        )
    }

    private fun runner(
        props: BillingProperties,
        stream: StreamSpec,
        durable: String,
        subject: String,
        handler: (Event) -> Unit,
    ): ConsumerRunner =
        ConsumerRunner(props.natsUrl, "billing-service-$durable", stream, ConsumerSettings(stream.name, durable, subject), handler)
}
