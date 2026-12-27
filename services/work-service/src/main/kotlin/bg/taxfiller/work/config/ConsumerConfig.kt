package bg.taxfiller.work.config

import bg.taxfiller.messaging.BillingEvents
import bg.taxfiller.messaging.CaseEvents
import bg.taxfiller.messaging.ConsumerRunner
import bg.taxfiller.messaging.ConsumerSettings
import bg.taxfiller.messaging.DocumentEvents
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.FirmEvents
import bg.taxfiller.messaging.PracticeEvents
import bg.taxfiller.messaging.StreamSpec
import bg.taxfiller.messaging.WorkEvents
import bg.taxfiller.records.AbsenceProjection
import bg.taxfiller.records.AccessProjection
import bg.taxfiller.work.event.BillingEventsListener
import bg.taxfiller.work.event.EngagementEventsListener
import bg.taxfiller.work.event.MemberEventsListener
import bg.taxfiller.work.event.PracticeEventsListener
import bg.taxfiller.work.event.ReturnEventsListener
import bg.taxfiller.work.event.WorkCommandListener
import bg.taxfiller.work.event.WorkEventConsumers
import bg.taxfiller.work.repository.BookingStore
import bg.taxfiller.work.service.AccessEventsService
import bg.taxfiller.work.service.FirmTransactions
import bg.taxfiller.work.service.JobFactory
import bg.taxfiller.work.service.JobHolds
import bg.taxfiller.work.service.JobInvoicing
import bg.taxfiller.work.service.MemberStatusService
import bg.taxfiller.work.service.RequestItemService
import bg.taxfiller.work.service.TaskFactory
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

/** The listeners of identity's, practice's and billing's events and of the work commands (they always exist; tests call them). */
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
        jobs: JobFactory,
        json: ObjectMapper,
        teams: BookingStore,
    ): PracticeEventsListener = PracticeEventsListener(AccessEventsService(projection, transactions, teams), jobs, json)

    @Bean
    fun billingEventsListener(
        jobs: JobInvoicing,
        holds: JobHolds,
        json: ObjectMapper,
    ): BillingEventsListener = BillingEventsListener(jobs, holds, json)

    @Bean
    fun workCommandListener(
        jobs: JobFactory,
        tasks: TaskFactory,
        requests: RequestItemService,
        json: ObjectMapper,
    ): WorkCommandListener = WorkCommandListener(jobs, tasks, requests, json)
}

/** The durable consumers (asyncapi: `work-identity-member-joined`, `work-practice-client-access-changed`, ...). */
@Configuration
@ConditionalOnProperty(prefix = "taxfiller.work", name = ["consumers-enabled"], havingValue = "true", matchIfMissing = true)
class EventConsumerConfig {
    @Bean
    @Suppress("LongParameterList") // wiring: every collaborator is a bean
    fun workEventConsumers(
        props: WorkProperties,
        members: MemberEventsListener,
        practice: PracticeEventsListener,
        commands: WorkCommandListener,
        billing: BillingEventsListener,
        returns: ReturnEventsListener,
        engagements: EngagementEventsListener,
    ): WorkEventConsumers {
        val identity = FirmEvents.streamSpec
        val practiceStream = PracticeEvents.streamSpec
        return WorkEventConsumers(
            listOf(
                runner(props, identity, "work-identity-member-joined", FirmEvents.MEMBER_JOINED, members::onJoined),
                runner(props, identity, "work-identity-member-deactivated", FirmEvents.MEMBER_DEACTIVATED, members::onDeactivated),
                runner(props, identity, "work-identity-member-absence-set", FirmEvents.ABSENCE_SET, members::onAbsenceSet),
                runner(props, identity, "work-identity-member-absence-removed", FirmEvents.ABSENCE_REMOVED, members::onAbsenceRemoved),
                runner(
                    props,
                    practiceStream,
                    "work-practice-client-access-changed",
                    PracticeEvents.CLIENT_ACCESS_CHANGED,
                    practice::onClientAccessChanged,
                ),
                runner(
                    props,
                    practiceStream,
                    "work-practice-portal-access-changed",
                    PracticeEvents.PORTAL_ACCESS_CHANGED,
                    practice::onPortalAccessChanged,
                ),
                runner(props, practiceStream, "work-practice-proposal-signed", PracticeEvents.PROPOSAL_SIGNED, practice::onProposalSigned),
                runner(
                    props,
                    WorkEvents.streamSpec,
                    "work-work-create-from-template",
                    WorkEvents.CREATE_FROM_TEMPLATE,
                    commands::onCreateFromTemplate,
                ),
                runner(props, WorkEvents.streamSpec, "work-work-create-task", WorkEvents.CREATE_TASK, commands::onCreateTask),
                runner(props, DocumentEvents.streamSpec, "work-document-received", DocumentEvents.RECEIVED, commands::onDocumentReceived),
                runner(
                    props,
                    BillingEvents.streamSpec,
                    "work-billing-firm-invoice-issued",
                    BillingEvents.FIRM_INVOICE_ISSUED,
                    billing::onInvoiceIssued,
                ),
                runner(
                    props,
                    BillingEvents.streamSpec,
                    "work-billing-firm-invoice-overdue",
                    BillingEvents.FIRM_INVOICE_OVERDUE,
                    billing::onInvoiceOverdue,
                ),
                runner(
                    props,
                    BillingEvents.streamSpec,
                    "work-billing-firm-invoice-paid",
                    BillingEvents.FIRM_INVOICE_PAID,
                    billing::onInvoicePaid,
                ),
                runner(
                    props,
                    BillingEvents.streamSpec,
                    "work-billing-firm-invoice-credited",
                    BillingEvents.FIRM_INVOICE_CREDITED,
                    billing::onInvoiceCredited,
                ),
            ) + returnRunners(props, returns) + engagementRunners(props, engagements),
        )
    }

    /** AF58-AF60: filing's case events (stream FILING) and practice's client statuses for the individual client's return. */
    private fun returnRunners(
        props: WorkProperties,
        returns: ReturnEventsListener,
    ): List<ConsumerRunner> {
        val filing = CaseEvents.streamSpec
        return listOf(
            runner(props, filing, "work-filing-case-created", CaseEvents.CREATED, returns::onCaseCreated),
            runner(props, filing, "work-filing-case-answers-changed", CASE_ANSWERS_CHANGED, returns::onCaseAnswersChanged),
            runner(props, filing, "work-filing-case-status-changed", CASE_STATUS_CHANGED, returns::onCaseStatusChanged),
            runner(props, filing, "work-filing-case-awaiting-approval", CaseEvents.AWAITING_APPROVAL, returns::onCaseAwaitingApproval),
            runner(props, filing, "work-filing-case-approved", CaseEvents.APPROVED, returns::onCaseApproved),
            runner(
                props,
                PracticeEvents.streamSpec,
                "work-practice-client-status-changed",
                PracticeEvents.CLIENT_STATUS_CHANGED,
                returns::onClientStatusChanged,
            ),
        )
    }

    /** TX04: practice's engagements, so recurring work comes back for one without a job. */
    private fun engagementRunners(
        props: WorkProperties,
        engagements: EngagementEventsListener,
    ): List<ConsumerRunner> {
        val stream = PracticeEvents.streamSpec
        return listOf(
            runner(props, stream, "work-practice-engagement-created", PracticeEvents.ENGAGEMENT_CREATED, engagements::onCreated),
            runner(props, stream, "work-practice-engagement-ended", PracticeEvents.ENGAGEMENT_ENDED, engagements::onEnded),
        )
    }

    private fun runner(
        props: WorkProperties,
        stream: StreamSpec,
        durable: String,
        subject: String,
        handler: (Event) -> Unit,
    ): ConsumerRunner =
        ConsumerRunner(props.natsUrl, "work-service-$durable", stream, ConsumerSettings(stream.name, durable, subject), handler)

    private companion object {
        /** filing-service's `case.status_changed` (libs/messaging names no constant for it). */
        const val CASE_STATUS_CHANGED = "case.status_changed"

        /** filing-service's `case.answers_changed` (AF58): every saved answer of a firm client's case. */
        const val CASE_ANSWERS_CHANGED = "case.answers_changed"
    }
}
