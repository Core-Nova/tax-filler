package bg.taxfiller.insights.config

import bg.taxfiller.insights.client.NatsStreamReplay
import bg.taxfiller.insights.event.BillingEventsListener
import bg.taxfiller.insights.event.ComplianceEventsListener
import bg.taxfiller.insights.event.ConversationEventsListener
import bg.taxfiller.insights.event.InsightsEventConsumers
import bg.taxfiller.insights.event.MemberEventsListener
import bg.taxfiller.insights.event.PracticeEventsListener
import bg.taxfiller.insights.event.RebuildOnStart
import bg.taxfiller.insights.event.SearchEventsListener
import bg.taxfiller.insights.event.WorkEventsListener
import bg.taxfiller.insights.model.StreamReplay
import bg.taxfiller.insights.model.Subscription
import bg.taxfiller.insights.model.TodaySettings
import bg.taxfiller.insights.service.AccessEventsService
import bg.taxfiller.insights.service.FactProjectionService
import bg.taxfiller.insights.service.FirmTransactions
import bg.taxfiller.insights.service.MemberStatusService
import bg.taxfiller.insights.service.RebuildService
import bg.taxfiller.messaging.BillingEvents
import bg.taxfiller.messaging.ComplianceEvents
import bg.taxfiller.messaging.ConsumerRunner
import bg.taxfiller.messaging.ConsumerSettings
import bg.taxfiller.messaging.ConversationEvents
import bg.taxfiller.messaging.FirmEvents
import bg.taxfiller.messaging.PracticeEvents
import bg.taxfiller.messaging.SearchEvents
import bg.taxfiller.messaging.WorkEvents
import bg.taxfiller.records.AccessProjection
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

/** Every subject the read models are fed from, with its durable name and handler (live consumers and the rebuild). */
data class InsightsSubscriptions(
    val all: List<Subscription>,
)

/** The listeners of the producers built before AX12 slice B. */
data class InsightsListeners(
    val members: MemberEventsListener,
    val practice: PracticeEventsListener,
    val work: WorkEventsListener,
    val compliance: ComplianceEventsListener,
    val billing: BillingEventsListener,
)

/** The listeners (they always exist; tests call them) and the subscriptions over them. */
@Configuration
class EventListenersConfig {
    @Bean
    fun memberEventsListener(
        projection: AccessProjection,
        transactions: FirmTransactions,
        facts: FactProjectionService,
        json: ObjectMapper,
    ): MemberEventsListener = MemberEventsListener(MemberStatusService(projection, transactions), facts, json)

    @Bean
    fun practiceEventsListener(
        projection: AccessProjection,
        transactions: FirmTransactions,
        facts: FactProjectionService,
        json: ObjectMapper,
    ): PracticeEventsListener = PracticeEventsListener(AccessEventsService(projection, transactions), facts, json)

    @Bean
    fun workEventsListener(
        facts: FactProjectionService,
        json: ObjectMapper,
        settings: TodaySettings,
    ): WorkEventsListener = WorkEventsListener(facts, json, settings.zone)

    @Bean
    fun complianceEventsListener(
        facts: FactProjectionService,
        json: ObjectMapper,
    ): ComplianceEventsListener = ComplianceEventsListener(facts, json)

    @Bean
    fun billingEventsListener(
        facts: FactProjectionService,
        json: ObjectMapper,
        settings: TodaySettings,
    ): BillingEventsListener = BillingEventsListener(facts, json, settings.zone)

    @Bean
    fun conversationEventsListener(
        facts: FactProjectionService,
        json: ObjectMapper,
    ): ConversationEventsListener = ConversationEventsListener(facts, json)

    @Bean
    fun searchEventsListener(
        facts: FactProjectionService,
        json: ObjectMapper,
    ): SearchEventsListener = SearchEventsListener(facts, json)

    /** Every listener, so the subscriptions are built from one bean. */
    @Bean
    fun insightsListeners(
        members: MemberEventsListener,
        practice: PracticeEventsListener,
        work: WorkEventsListener,
        compliance: ComplianceEventsListener,
        billing: BillingEventsListener,
    ): InsightsListeners = InsightsListeners(members, practice, work, compliance, billing)

    @Bean
    fun insightsSubscriptions(
        listeners: InsightsListeners,
        conversation: ConversationEventsListener,
        search: SearchEventsListener,
    ): InsightsSubscriptions =
        InsightsSubscriptions(
            memberSubscriptions(listeners.members) + practiceSubscriptions(listeners.practice) + workSubscriptions(listeners.work) +
                complianceSubscriptions(listeners.compliance) + billingSubscriptions(listeners.billing) +
                conversationSubscriptions(conversation) + searchSubscriptions(search),
        )

    private fun memberSubscriptions(members: MemberEventsListener): List<Subscription> {
        val stream = FirmEvents.streamSpec
        return listOf(
            Subscription(stream, FirmEvents.MEMBER_JOINED, "insights-identity-member-joined", members::onJoined),
            Subscription(stream, FirmEvents.MEMBER_DEACTIVATED, "insights-identity-member-deactivated", members::onDeactivated),
            Subscription(stream, FirmEvents.ABSENCE_SET, "insights-identity-member-absence-set", members::onAbsenceSet),
            Subscription(stream, FirmEvents.ABSENCE_REMOVED, "insights-identity-member-absence-removed", members::onAbsenceRemoved),
        )
    }

    private fun conversationSubscriptions(conversation: ConversationEventsListener): List<Subscription> {
        val stream = ConversationEvents.streamSpec
        return listOf(
            Subscription(
                stream,
                ConversationEvents.TRIAGE_ITEM_CREATED,
                "insights-conversation-triage-item-created",
                conversation::onTriageCreated,
            ),
            Subscription(
                stream,
                ConversationEvents.TRIAGE_ITEM_CHANGED,
                "insights-conversation-triage-item-changed",
                conversation::onTriageChanged,
            ),
            Subscription(
                stream,
                ConversationEvents.FEEDBACK_RATED,
                "insights-conversation-feedback-rated",
                conversation::onFeedbackRated,
            ),
            Subscription(
                stream,
                ConversationEvents.MESSAGE_RECEIVED,
                "insights-conversation-message-received",
                conversation::onMessageReceived,
            ),
            Subscription(stream, ConversationEvents.REPLY_SENT, "insights-conversation-reply-sent", conversation::onReplySent),
        )
    }

    private fun searchSubscriptions(search: SearchEventsListener): List<Subscription> {
        val stream = SearchEvents.streamSpec
        return listOf(
            Subscription(stream, SearchEvents.DOC_UPSERTED, "insights-search-doc-upserted", search::onDocUpserted),
            Subscription(stream, SearchEvents.DOC_REMOVED, "insights-search-doc-removed", search::onDocRemoved),
        )
    }

    private fun practiceSubscriptions(practice: PracticeEventsListener): List<Subscription> {
        val stream = PracticeEvents.streamSpec
        return listOf(
            Subscription(
                stream,
                PracticeEvents.CLIENT_ACCESS_CHANGED,
                "insights-practice-client-access-changed",
                practice::onClientAccessChanged,
            ),
            Subscription(
                stream,
                PracticeEvents.PORTAL_ACCESS_CHANGED,
                "insights-practice-portal-access-changed",
                practice::onPortalAccessChanged,
            ),
            Subscription(stream, PracticeEvents.POA_EXPIRING, "insights-practice-poa-expiring", practice::onPoaExpiring),
            Subscription(stream, PracticeEvents.KEP_EXPIRING, "insights-practice-kep-expiring", practice::onKepExpiring),
        )
    }

    private fun workSubscriptions(work: WorkEventsListener): List<Subscription> {
        val stream = WorkEvents.streamSpec
        return listOf(
            Subscription(stream, WorkEvents.JOB_STATUS_CHANGED, "insights-work-job-status-changed", work::onJobStatusChanged),
            Subscription(stream, WorkEvents.JOB_ASSIGNED, "insights-work-job-assigned", work::onJobAssigned),
            Subscription(stream, WorkEvents.JOB_PLANNED, "insights-work-job-planned", work::onJobPlanned),
            Subscription(stream, WorkEvents.TIME_ENTRY_CHANGED, "insights-work-time-entry-changed", work::onTimeEntryChanged),
            Subscription(stream, WorkEvents.MEETING_CHANGED, "insights-work-meeting-changed", work::onMeetingChanged),
            Subscription(stream, WorkEvents.CAPACITY_CHANGED, "insights-work-capacity-changed", work::onCapacityChanged),
            Subscription(stream, WorkEvents.APPROVAL_REQUESTED, "insights-work-approval-requested", work::onApprovalRequested),
            Subscription(stream, WorkEvents.APPROVAL_ANSWERED, "insights-work-approval-answered", work::onApprovalAnswered),
            Subscription(stream, WorkEvents.TIMESHEET_SUBMITTED, "insights-work-timesheet-submitted", work::onTimesheetSubmitted),
            Subscription(stream, WorkEvents.TIMESHEET_APPROVED, "insights-work-timesheet-approved", work::onTimesheetApproved),
            Subscription(stream, WorkEvents.DEADLINE_DUE_SOON, "insights-work-deadline-due-soon", work::onDeadline),
            Subscription(stream, WorkEvents.DEADLINE_MISSED, "insights-work-deadline-missed", work::onDeadline),
            Subscription(stream, WorkEvents.DEADLINE_CLOSED, "insights-work-deadline-closed", work::onDeadlineClosed),
            Subscription(stream, WorkEvents.REQUEST_SENT, "insights-work-request-sent", work::onRequestSent),
            Subscription(stream, WorkEvents.REQUEST_COMPLETED, "insights-work-request-completed", work::onRequestCompleted),
        )
    }

    private fun complianceSubscriptions(compliance: ComplianceEventsListener): List<Subscription> {
        val stream = ComplianceEvents.streamSpec
        return listOf(
            Subscription(stream, ComplianceEvents.AML_SUBMITTED, "insights-compliance-aml-submitted", compliance::onAmlEvent),
            Subscription(stream, ComplianceEvents.AML_HIGH_RISK, "insights-compliance-aml-high-risk", compliance::onAmlEvent),
            Subscription(stream, ComplianceEvents.AML_APPROVED, "insights-compliance-aml-approved", compliance::onAmlEvent),
            Subscription(stream, ComplianceEvents.AML_REREVIEW_DUE, "insights-compliance-aml-rereview-due", compliance::onAmlEvent),
        )
    }

    private fun billingSubscriptions(billing: BillingEventsListener): List<Subscription> {
        val stream = BillingEvents.streamSpec
        return listOf(
            Subscription(stream, BillingEvents.FIRM_INVOICE_ISSUED, "insights-billing-firm-invoice-issued", billing::onInvoiceEvent),
            Subscription(
                stream,
                BillingEventsListener.PARTLY_PAID_SUBJECT,
                "insights-billing-firm-invoice-partly-paid",
                billing::onInvoiceEvent,
            ),
            Subscription(stream, BillingEvents.FIRM_INVOICE_PAID, "insights-billing-firm-invoice-paid", billing::onInvoiceEvent),
            Subscription(stream, BillingEvents.FIRM_INVOICE_OVERDUE, "insights-billing-firm-invoice-overdue", billing::onInvoiceEvent),
            Subscription(stream, BillingEvents.FIRM_INVOICE_CREDITED, "insights-billing-firm-invoice-credited", billing::onInvoiceEvent),
        )
    }
}

/** The rebuild: the streams replayed through the same handlers (NATS), and the run at start-up when asked for. */
@Configuration
class RebuildConfig {
    @Bean
    fun streamReplay(props: InsightsProperties): StreamReplay = NatsStreamReplay(props.natsUrl)

    @Bean
    fun rebuildService(
        replay: StreamReplay,
        subscriptions: InsightsSubscriptions,
    ): RebuildService = RebuildService(replay, subscriptions.all)

    @Bean
    @ConditionalOnProperty(prefix = "taxfiller.insights", name = ["rebuild-on-start"], havingValue = "true")
    fun rebuildOnStart(rebuild: RebuildService): RebuildOnStart = RebuildOnStart(rebuild)
}

/** The durable consumers (asyncapi: `insights-identity-member-joined`, `insights-work-job-status-changed`, ...). */
@Configuration
@ConditionalOnProperty(prefix = "taxfiller.insights", name = ["consumers-enabled"], havingValue = "true", matchIfMissing = true)
class EventConsumerConfig {
    @Bean
    fun insightsEventConsumers(
        props: InsightsProperties,
        subscriptions: InsightsSubscriptions,
    ): InsightsEventConsumers =
        InsightsEventConsumers(
            subscriptions.all.map {
                ConsumerRunner(
                    props.natsUrl,
                    "insights-service-${it.durable}",
                    it.stream,
                    ConsumerSettings(it.stream.name, it.durable, it.subject),
                    it.handler,
                )
            },
        )
}
