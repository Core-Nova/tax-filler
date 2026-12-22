package bg.taxfiller.admin.config

import bg.taxfiller.admin.event.NatsFlagChangePublisher
import bg.taxfiller.admin.event.NoopFlagChangePublisher
import bg.taxfiller.admin.event.UsageConsumerLifecycle
import bg.taxfiller.admin.mapper.FlagDtoMapper
import bg.taxfiller.admin.mapper.FlagEntityMapper
import bg.taxfiller.admin.mapper.UsageDtoMapper
import bg.taxfiller.admin.mapper.UsageEventMapper
import bg.taxfiller.admin.repository.JdbcFlagHistoryRepository
import bg.taxfiller.admin.repository.JdbcFlagValueRepository
import bg.taxfiller.admin.repository.JdbcUsageRepository
import bg.taxfiller.admin.service.DevFlagSeeder
import bg.taxfiller.admin.service.FlagAdminService
import bg.taxfiller.admin.service.FlagChangeCommands
import bg.taxfiller.admin.service.FlagChangePublisher
import bg.taxfiller.admin.service.FlagChangeRecorder
import bg.taxfiller.admin.service.FlagRequestGate
import bg.taxfiller.admin.service.FlagSnapshotService
import bg.taxfiller.admin.service.FlagStateLoader
import bg.taxfiller.admin.service.ProductAnalyticsService
import bg.taxfiller.admin.service.RuleValidator
import bg.taxfiller.admin.service.UsageEventHandler
import bg.taxfiller.admin.service.UsageQueryService
import bg.taxfiller.admin.service.UsageRecorder
import bg.taxfiller.admin.service.UsageRequestGate
import bg.taxfiller.flags.registry.FlagRegistry
import bg.taxfiller.messaging.FlagsContract
import bg.taxfiller.messaging.JetStreamCommandPublisher
import bg.taxfiller.security.authz.CataloguePolicyDecider
import bg.taxfiller.security.authz.PolicyDecider
import com.fasterxml.jackson.databind.ObjectMapper
import org.slf4j.LoggerFactory
import org.springframework.boot.context.properties.EnableConfigurationProperties
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.simple.JdbcClient
import java.time.Clock
import java.time.LocalDate

/** Wires interfaces to implementations; the only place that knows which publisher is in use. */
@Configuration
@EnableConfigurationProperties(AdminProperties::class)
class AdminConfig {
    private val log = LoggerFactory.getLogger(AdminConfig::class.java)

    @Bean
    fun clock(): Clock = Clock.systemUTC()

    /** The shared decision function (permission catalogue); libs/web builds the guard and the `@Requires` check on it. */
    @Bean
    fun policyDecider(): PolicyDecider = CataloguePolicyDecider()

    /** The registry is read once at start; a malformed registry stops the service. */
    @Bean
    fun flagRegistry(clock: Clock): FlagRegistry {
        val registry = FlagRegistry.fromClasspath()
        registry.expired(LocalDate.now(clock)).forEach { log.warn("flag {} is past its removeBy date {}", it.key, it.removeBy) }
        return registry
    }

    @Bean
    fun flagValueRepository(jdbc: JdbcClient): JdbcFlagValueRepository = JdbcFlagValueRepository(jdbc)

    @Bean
    fun flagHistoryRepository(jdbc: JdbcClient): JdbcFlagHistoryRepository = JdbcFlagHistoryRepository(jdbc)

    @Bean
    fun flagEntityMapper(json: ObjectMapper): FlagEntityMapper = FlagEntityMapper(json)

    @Bean
    fun flagDtoMapper(): FlagDtoMapper = FlagDtoMapper()

    @Bean
    fun flagRequestGate(props: AdminProperties): FlagRequestGate = FlagRequestGate(props.environments.toSet(), props.environment)

    @Bean
    fun flagChangePublisher(
        props: AdminProperties,
        json: ObjectMapper,
    ): FlagChangePublisher =
        if (props.nats.enabled) {
            val bus = JetStreamCommandPublisher(props.nats.url, "admin-service", FlagsContract.streamSpec)
            NatsFlagChangePublisher(bus, json)
        } else {
            NoopFlagChangePublisher()
        }

    @Bean
    fun flagStateLoader(
        registry: FlagRegistry,
        values: JdbcFlagValueRepository,
        history: JdbcFlagHistoryRepository,
        mapper: FlagEntityMapper,
    ): FlagStateLoader = FlagStateLoader(registry, values, history, mapper)

    @Bean
    fun flagChangeRecorder(
        values: JdbcFlagValueRepository,
        history: JdbcFlagHistoryRepository,
        mapper: FlagEntityMapper,
        clock: Clock,
    ): FlagChangeRecorder = FlagChangeRecorder(values, values, history, mapper, clock)

    @Bean
    fun flagChangeCommands(
        recorder: FlagChangeRecorder,
        publisher: FlagChangePublisher,
    ): FlagChangeCommands = FlagChangeCommands(RuleValidator(), recorder, publisher)

    /** Used only by the development DevFlagSeedRunner (profiles dev and local). */
    @Bean
    fun devFlagSeeder(
        loader: FlagStateLoader,
        commands: FlagChangeCommands,
    ): DevFlagSeeder = DevFlagSeeder(loader, commands)

    @Bean
    fun flagSnapshotService(
        gate: FlagRequestGate,
        loader: FlagStateLoader,
    ): FlagSnapshotService = FlagSnapshotService(gate, loader)

    @Bean
    fun flagAdminService(
        gate: FlagRequestGate,
        loader: FlagStateLoader,
        commands: FlagChangeCommands,
        history: JdbcFlagHistoryRepository,
        mapper: FlagEntityMapper,
    ): FlagAdminService = FlagAdminService(gate, loader, commands, history, mapper)

    @Bean
    fun usageRepository(jdbc: JdbcClient): JdbcUsageRepository = JdbcUsageRepository(jdbc)

    @Bean
    fun usageEventMapper(
        json: ObjectMapper,
        clock: Clock,
    ): UsageEventMapper = UsageEventMapper(json, clock)

    @Bean
    fun usageDtoMapper(): UsageDtoMapper = UsageDtoMapper()

    @Bean
    fun usageRecorder(
        repository: JdbcUsageRepository,
        clock: Clock,
    ): UsageRecorder = UsageRecorder(repository, repository, clock)

    @Bean
    fun usageEventHandler(
        mapper: UsageEventMapper,
        recorder: UsageRecorder,
    ): UsageEventHandler = UsageEventHandler(mapper, recorder)

    @Bean
    fun usageQueryService(
        repository: JdbcUsageRepository,
        analytics: ProductAnalyticsService,
        clock: Clock,
    ): UsageQueryService = UsageQueryService(UsageRequestGate(), repository, analytics, clock)

    @Bean
    fun usageConsumerLifecycle(
        props: AdminProperties,
        handler: UsageEventHandler,
        recorder: UsageRecorder,
    ): UsageConsumerLifecycle = UsageConsumerLifecycle(props.nats.url, props.nats.enabled, handler, recorder::purge)
}
