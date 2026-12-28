package bg.taxfiller.work.config

import bg.taxfiller.records.ProjectionClock
import bg.taxfiller.security.Scopes
import bg.taxfiller.security.service.ClientCredentialsTokens
import bg.taxfiller.security.service.HttpTokenEndpoint
import bg.taxfiller.security.service.ServiceClientCredentials
import bg.taxfiller.work.client.HttpRequiredDocuments
import bg.taxfiller.work.event.ReturnEventsListener
import bg.taxfiller.work.event.ReturnSyncScheduler
import bg.taxfiller.work.event.WorkEventRecorder
import bg.taxfiller.work.model.DeadlineSource
import bg.taxfiller.work.model.FeatureFlags
import bg.taxfiller.work.model.RequiredDocumentsSource
import bg.taxfiller.work.repository.ClientCaseStore
import bg.taxfiller.work.repository.ClientStatusStore
import bg.taxfiller.work.repository.ConsumedEvents
import bg.taxfiller.work.repository.JdbcClientCaseStore
import bg.taxfiller.work.repository.JdbcClientStatusStore
import bg.taxfiller.work.repository.JdbcReturnSyncStore
import bg.taxfiller.work.repository.PortalDirectory
import bg.taxfiller.work.repository.ReturnSyncStore
import bg.taxfiller.work.service.ApprovalAnswerService
import bg.taxfiller.work.service.CaseLockTimes
import bg.taxfiller.work.service.JobServerFields
import bg.taxfiller.work.service.PersonalReturnPlanner
import bg.taxfiller.work.service.PortalReturnFiledNotice
import bg.taxfiller.work.service.PortalReturnService
import bg.taxfiller.work.service.RecordCommandService
import bg.taxfiller.work.service.RecordCore
import bg.taxfiller.work.service.RecordTransitionService
import bg.taxfiller.work.service.RequestWriter
import bg.taxfiller.work.service.ReturnApprovalPorts
import bg.taxfiller.work.service.ReturnApprovals
import bg.taxfiller.work.service.ReturnCaseEvents
import bg.taxfiller.work.service.ReturnCasePorts
import bg.taxfiller.work.service.ReturnFiledNotice
import bg.taxfiller.work.service.ReturnHoldPorts
import bg.taxfiller.work.service.ReturnHolds
import bg.taxfiller.work.service.ReturnJobPlanner
import bg.taxfiller.work.service.ReturnJobSettings
import bg.taxfiller.work.service.ReturnPlannerPorts
import bg.taxfiller.work.service.ReturnRequestSync
import bg.taxfiller.work.service.ReturnSyncPorts
import bg.taxfiller.work.service.ReturnSyncTiming
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.http.client.SimpleClientHttpRequestFactory
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.scheduling.annotation.EnableScheduling
import org.springframework.web.client.RestClient
import java.time.Clock
import java.time.Duration

/** work-service's own client-credentials tokens (P06); null when no secret is configured. */
object ServiceClients {
    fun tokens(
        client: WorkProperties.ServiceClient,
        scope: String,
        clock: Clock,
    ): ClientCredentialsTokens? {
        if (client.clientSecret.isBlank() || client.tokenUrl.isBlank()) return null
        return ClientCredentialsTokens(
            HttpTokenEndpoint(client.tokenUrl),
            ServiceClientCredentials(client.clientId, client.clientSecret),
            scope,
            clock,
        )
    }
}

/**
 * The individual client's return (AF58, AF59, AF60): the case and status projections, the return's document request
 * synced from filing-service (service call `work-filing-required-documents`), the personal return job's plan, the job
 * following filing's approval, the "return filed" notice and the portal's returns.
 */
@Configuration
class ReturnJourneyConfig {
    @Bean
    fun clientCaseStore(jdbc: JdbcClient): ClientCaseStore = JdbcClientCaseStore(jdbc)

    @Bean
    fun returnSyncStore(jdbc: JdbcClient): ReturnSyncStore = JdbcReturnSyncStore(jdbc)

    @Bean
    fun clientStatusStore(jdbc: JdbcClient): ClientStatusStore = JdbcClientStatusStore(jdbc)

    /** filing's required documents with work-service's own token (scope `documents:required`); tests replace it. */
    @Bean
    fun requiredDocumentsSource(
        props: WorkProperties,
        clock: Clock,
    ): RequiredDocumentsSource {
        val requests =
            SimpleClientHttpRequestFactory().apply {
                setConnectTimeout(TIMEOUT)
                setReadTimeout(TIMEOUT)
            }
        val http =
            RestClient
                .builder()
                .baseUrl(props.filingUrl)
                .requestFactory(requests)
                .build()
        return HttpRequiredDocuments(http, ServiceClients.tokens(props.serviceClient, Scopes.DOCUMENTS_REQUIRED, clock))
    }

    @Bean
    @Suppress("LongParameterList") // wiring: every collaborator is a bean
    fun returnRequestSync(
        core: RecordCore,
        source: RequiredDocumentsSource,
        cases: ClientCaseStore,
        queue: ReturnSyncStore,
        commands: RecordCommandService,
        writer: RequestWriter,
        events: WorkEventRecorder,
        flags: FeatureFlags,
        json: ObjectMapper,
        props: WorkProperties,
    ): ReturnRequestSync {
        val returns = props.returns
        val timing =
            ReturnSyncTiming(
                Duration.ofSeconds(returns.syncDebounceSeconds),
                returns.syncBatch,
                Duration.ofSeconds(returns.syncRetrySeconds),
                Duration.ofSeconds(returns.syncRetryMaxSeconds),
            )
        return ReturnRequestSync(core, ReturnSyncPorts(source, cases, queue, commands, writer, events, flags, json, timing))
    }

    @Bean
    fun caseLockTimes(clock: ProjectionClock): CaseLockTimes = CaseLockTimes(clock)

    @Bean
    fun jobServerFields(core: RecordCore): JobServerFields = JobServerFields(core)

    @Bean
    @Suppress("LongParameterList") // wiring: every collaborator is a bean
    fun returnCaseEvents(
        core: RecordCore,
        cases: ClientCaseStore,
        sync: ReturnRequestSync,
        jobs: JobServerFields,
        consumed: ConsumedEvents,
        flags: FeatureFlags,
        props: WorkProperties,
        lockTimes: CaseLockTimes,
    ): ReturnCaseEvents = ReturnCaseEvents(core, ReturnCasePorts(cases, sync, jobs, consumed, flags, props.returns.serviceKey, lockTimes))

    @Bean
    @Suppress("LongParameterList") // wiring: every collaborator is a bean
    fun returnApprovals(
        core: RecordCore,
        transitions: RecordTransitionService,
        answers: ApprovalAnswerService,
        consumed: ConsumedEvents,
        flags: FeatureFlags,
        lockTimes: CaseLockTimes,
    ): ReturnApprovals = ReturnApprovals(core, ReturnApprovalPorts(transitions, answers, consumed, flags, lockTimes))

    @Bean
    fun returnHolds(
        core: RecordCore,
        statuses: ClientStatusStore,
        jobs: JobServerFields,
        consumed: ConsumedEvents,
        flags: FeatureFlags,
    ): ReturnHolds = ReturnHolds(core, ReturnHoldPorts(statuses, jobs, consumed, flags))

    @Bean
    @Suppress("LongParameterList") // wiring: every collaborator is a bean
    fun returnJobPlanner(
        deadlines: DeadlineSource,
        cases: ClientCaseStore,
        statuses: ClientStatusStore,
        sync: ReturnRequestSync,
        flags: FeatureFlags,
        props: WorkProperties,
    ): ReturnJobPlanner =
        PersonalReturnPlanner(
            ReturnJobSettings(props.returns.serviceKey, props.returns.dueRule),
            ReturnPlannerPorts(deadlines, cases, statuses, sync, flags),
        )

    @Bean
    fun returnFiledNotice(
        portal: PortalDirectory,
        events: WorkEventRecorder,
        flags: FeatureFlags,
    ): ReturnFiledNotice = PortalReturnFiledNotice(portal, events, flags)

    @Bean
    fun portalReturnService(
        core: RecordCore,
        portal: PortalDirectory,
        cases: ClientCaseStore,
        flags: FeatureFlags,
    ): PortalReturnService = PortalReturnService(core, portal, cases, flags)

    @Bean
    fun returnEventsListener(
        cases: ReturnCaseEvents,
        approvals: ReturnApprovals,
        holds: ReturnHolds,
        json: ObjectMapper,
    ): ReturnEventsListener = ReturnEventsListener(cases, approvals, holds, json)

    private companion object {
        val TIMEOUT: Duration = Duration.ofSeconds(5)
    }
}

/** The return's sync sweep (AF58); only with `taxfiller.work.automations.sweep-enabled` (one switch for the sweeps). */
@Configuration
@EnableScheduling
@ConditionalOnProperty(prefix = "taxfiller.work.automations", name = ["sweep-enabled"], havingValue = "true", matchIfMissing = true)
class ReturnSyncSchedulingConfig {
    @Bean
    fun returnSyncScheduler(sync: ReturnRequestSync): ReturnSyncScheduler = ReturnSyncScheduler(sync)
}
