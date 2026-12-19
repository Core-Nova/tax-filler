package bg.taxfiller.admin.config

import bg.taxfiller.admin.event.ErasureEventRecorder
import bg.taxfiller.admin.event.OutboxErasureEventRecorder
import bg.taxfiller.admin.event.UserDeletedConsumer
import bg.taxfiller.admin.event.UserDeletedListener
import bg.taxfiller.admin.mapper.HelpSupportDtoMapper
import bg.taxfiller.admin.mapper.HelpSupportEntityMapper
import bg.taxfiller.admin.repository.ErasedUsers
import bg.taxfiller.admin.repository.JdbcErasedUsers
import bg.taxfiller.admin.repository.JdbcHelpArticleRepository
import bg.taxfiller.admin.repository.JdbcSupportRequestRepository
import bg.taxfiller.admin.service.FlagStateLoader
import bg.taxfiller.admin.service.HelpArticleAdminService
import bg.taxfiller.admin.service.HelpArticleReadService
import bg.taxfiller.admin.service.HelpSupportInput
import bg.taxfiller.admin.service.SupportErasureService
import bg.taxfiller.admin.service.SupportFlags
import bg.taxfiller.admin.service.SupportInboxService
import bg.taxfiller.admin.service.SupportRequestOwners
import bg.taxfiller.admin.service.SupportRequestService
import bg.taxfiller.flags.client.SnapshotSource
import bg.taxfiller.flags.model.FlagSnapshot
import bg.taxfiller.flags.provider.TaxfillerFlagProvider
import bg.taxfiller.flags.registry.FlagRegistry
import bg.taxfiller.flags.store.FlagSnapshotStore
import bg.taxfiller.flags.store.SnapshotRefresher
import bg.taxfiller.messaging.ConsumerRunner
import bg.taxfiller.messaging.ConsumerSettings
import bg.taxfiller.messaging.ErasureEvents
import bg.taxfiller.messaging.IdentityEvents
import bg.taxfiller.messaging.OutboxStore
import bg.taxfiller.security.authz.ResourceOwnerLoader
import bg.taxfiller.web.NotFoundException
import com.fasterxml.jackson.databind.ObjectMapper
import dev.openfeature.sdk.ImmutableContext
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.core.Ordered
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.web.servlet.HandlerInterceptor
import org.springframework.web.servlet.config.annotation.InterceptorRegistry
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer
import java.time.Clock

/** admin-service reads its own flag values straight from its store: the snapshot it serves to everyone else. */
class LocalSnapshotSource(
    private val loader: FlagStateLoader,
    private val environment: String,
) : SnapshotSource {
    override fun fetch(): FlagSnapshot = loader.snapshot(environment)
}

/** [SupportFlags] through the shared OpenFeature provider of libs/flags; the flag is global, so no targeting key. */
class OpenFeatureSupportFlags(
    private val provider: TaxfillerFlagProvider,
) : SupportFlags {
    override fun helpCenterOn(): Boolean = provider.getBooleanEvaluation(SupportFlags.HELP_CENTER, false, ImmutableContext()).value
}

/** `support.help_center` off: every help and support route answers 404, before the access check (OP08). */
class HelpCenterFlagGate(
    private val flags: SupportFlags,
) : HandlerInterceptor {
    override fun preHandle(
        request: HttpServletRequest,
        response: HttpServletResponse,
        handler: Any,
    ): Boolean {
        if (!flags.helpCenterOn()) throw NotFoundException()
        return true
    }
}

/** Help articles and the support inbox (OP08): repositories, services, mappers, the flag client and its route gate. */
@Configuration
class HelpSupportConfig {
    @Bean
    fun helpArticleRepository(jdbc: JdbcClient): JdbcHelpArticleRepository = JdbcHelpArticleRepository(jdbc)

    @Bean
    fun supportRequestRepository(jdbc: JdbcClient): JdbcSupportRequestRepository = JdbcSupportRequestRepository(jdbc)

    @Bean
    fun helpSupportInput(): HelpSupportInput = HelpSupportInput()

    @Bean
    fun helpSupportEntityMapper(): HelpSupportEntityMapper = HelpSupportEntityMapper()

    @Bean
    fun helpSupportDtoMapper(): HelpSupportDtoMapper = HelpSupportDtoMapper()

    @Bean
    fun helpArticleReadService(
        repository: JdbcHelpArticleRepository,
        input: HelpSupportInput,
        mapper: HelpSupportEntityMapper,
    ): HelpArticleReadService = HelpArticleReadService(repository, input, mapper)

    @Bean
    fun helpArticleAdminService(
        repository: JdbcHelpArticleRepository,
        input: HelpSupportInput,
        mapper: HelpSupportEntityMapper,
        clock: Clock,
    ): HelpArticleAdminService = HelpArticleAdminService(repository, repository, input, mapper, clock)

    @Bean
    fun supportRequestService(
        repository: JdbcSupportRequestRepository,
        input: HelpSupportInput,
        mapper: HelpSupportEntityMapper,
        clock: Clock,
    ): SupportRequestService = SupportRequestService(repository, repository, input, mapper, clock)

    @Bean
    fun supportInboxService(
        repository: JdbcSupportRequestRepository,
        input: HelpSupportInput,
        mapper: HelpSupportEntityMapper,
        clock: Clock,
    ): SupportInboxService = SupportInboxService(repository, repository, input, mapper, clock)

    /** Who owns a support request, so a staff decision on one names the person (`@Requires(resource = ...)`). */
    @Bean
    fun supportRequestOwners(repository: JdbcSupportRequestRepository): ResourceOwnerLoader = SupportRequestOwners(repository)

    @Bean
    fun erasedUsers(jdbc: JdbcClient): ErasedUsers = JdbcErasedUsers(jdbc)

    /** `user.erasure_completed` through the outbox (V3), published by the relay of [AuditOutboxConfig]. */
    @Bean
    fun erasureEventRecorder(
        outbox: OutboxStore,
        json: ObjectMapper,
    ): ErasureEventRecorder = OutboxErasureEventRecorder(outbox, json)

    @Bean
    fun supportErasureService(
        repository: JdbcSupportRequestRepository,
        erased: ErasedUsers,
        events: ErasureEventRecorder,
        clock: Clock,
    ): SupportErasureService = SupportErasureService(repository, erased, events, clock)

    @Bean
    fun userDeletedListener(
        json: ObjectMapper,
        erasure: SupportErasureService,
    ): UserDeletedListener = UserDeletedListener(json, erasure)

    /** M14: erases a deleted account's support correspondence; runs while `taxfiller.admin.nats.enabled` is true. */
    @Bean
    fun userDeletedConsumer(
        props: AdminProperties,
        listener: UserDeletedListener,
    ): UserDeletedConsumer =
        UserDeletedConsumer(
            props.nats.enabled,
            ConsumerRunner(
                props.nats.url,
                "admin-service-erasure",
                IdentityEvents.streamSpec,
                ConsumerSettings(ErasureEvents.STREAM, UserDeletedConsumer.DURABLE, ErasureEvents.USER_DELETED),
                listener::onEvent,
            ),
        )

    /** The service's own flag values for its environment; libs/web's error reporting switch reads it too. */
    @Bean
    fun flagSnapshotStore(
        registry: FlagRegistry,
        loader: FlagStateLoader,
        props: AdminProperties,
    ): FlagSnapshotStore = FlagSnapshotStore(registry, LocalSnapshotSource(loader, props.environment), props.environment)

    /** Refreshed at start and every 30 s, like any other reader's snapshot. */
    @Bean(destroyMethod = "close")
    fun flagSnapshotRefresher(store: FlagSnapshotStore): SnapshotRefresher = SnapshotRefresher(store).start()

    @Bean
    fun supportFlags(store: FlagSnapshotStore): SupportFlags = OpenFeatureSupportFlags(TaxfillerFlagProvider(store))

    @Bean
    fun helpCenterFlagGate(flags: SupportFlags): WebMvcConfigurer =
        object : WebMvcConfigurer {
            override fun addInterceptors(registry: InterceptorRegistry) {
                registry
                    .addInterceptor(HelpCenterFlagGate(flags))
                    .addPathPatterns(GATED_PATHS)
                    .order(Ordered.HIGHEST_PRECEDENCE)
            }
        }

    private companion object {
        val GATED_PATHS =
            listOf(
                "/v1/help/**",
                "/v1/support/**",
                "/v1/admin/help/**",
                "/v1/admin/support/**",
            )
    }
}
