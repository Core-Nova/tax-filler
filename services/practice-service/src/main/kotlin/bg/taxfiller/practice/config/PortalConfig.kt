package bg.taxfiller.practice.config

import bg.taxfiller.contracts.identity.IdentityRestClient
import bg.taxfiller.practice.client.HttpPortalInvitations
import bg.taxfiller.practice.event.PortalJoinListener
import bg.taxfiller.practice.event.PracticeEventRecorder
import bg.taxfiller.practice.mapper.PortalEntityMapper
import bg.taxfiller.practice.model.BearerTokenSource
import bg.taxfiller.practice.model.PortalInvitations
import bg.taxfiller.practice.service.ClientReferences
import bg.taxfiller.practice.service.PortalAccessAnnouncer
import bg.taxfiller.practice.service.PortalAccessRules
import bg.taxfiller.practice.service.PortalAccessWriter
import bg.taxfiller.practice.service.PortalEntityService
import bg.taxfiller.practice.service.PortalInviteService
import bg.taxfiller.practice.service.PortalJoinService
import bg.taxfiller.practice.service.RecordCore
import bg.taxfiller.practice.service.RecordRules
import bg.taxfiller.practice.service.RecordStore
import bg.taxfiller.records.AccessProjection
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.http.HttpHeaders
import org.springframework.web.context.request.RequestContextHolder
import org.springframework.web.context.request.ServletRequestAttributes
import java.time.Clock
import java.time.Duration

private val IDENTITY_CONNECT_TIMEOUT: Duration = Duration.ofSeconds(2)
private val IDENTITY_READ_TIMEOUT: Duration = Duration.ofSeconds(5)

/** The bearer token of the request on this thread (already verified), to ask identity-service as the caller. */
class RequestBearerToken : BearerTokenSource {
    override fun current(): String? =
        (RequestContextHolder.getRequestAttributes() as? ServletRequestAttributes)
            ?.request
            ?.getHeader(HttpHeaders.AUTHORIZATION)
            ?.takeIf { it.startsWith(BEARER, ignoreCase = true) }
            ?.substring(BEARER.length)
            ?.trim()

    private companion object {
        const val BEARER = "Bearer "
    }
}

/** Portal access: its rules, the invitation through identity-service and the contact's acceptance (an event). */
@Configuration
class PortalConfig {
    @Bean
    fun portalAccessAnnouncer(
        projection: AccessProjection,
        events: PracticeEventRecorder,
    ): PortalAccessAnnouncer = PortalAccessAnnouncer(projection, events)

    @Bean
    fun portalAccessWriter(
        store: RecordStore,
        announcer: PortalAccessAnnouncer,
        clock: Clock,
    ): PortalAccessWriter = PortalAccessWriter(store, announcer, clock)

    @Bean
    fun portalAccessRules(
        store: RecordStore,
        clients: ClientReferences,
        announcer: PortalAccessAnnouncer,
        clock: Clock,
    ): RecordRules = PortalAccessRules(clients, store.reader, announcer, clock)

    @Bean
    fun portalInvitations(props: PracticeProperties): PortalInvitations =
        HttpPortalInvitations(IdentityRestClient(timedRestClient(props.identityUrl, IDENTITY_CONNECT_TIMEOUT, IDENTITY_READ_TIMEOUT)))

    @Bean
    fun bearerTokenSource(): BearerTokenSource = RequestBearerToken()

    @Bean
    fun portalInviteService(
        core: RecordCore,
        invitations: PortalInvitations,
        tokens: BearerTokenSource,
    ): PortalInviteService = PortalInviteService(core, invitations, tokens)

    @Bean
    fun portalEntityService(core: RecordCore): PortalEntityService = PortalEntityService(core)

    @Bean
    fun portalEntityMapper(): PortalEntityMapper = PortalEntityMapper()

    @Bean
    fun portalJoinListener(
        core: RecordCore,
        writer: PortalAccessWriter,
        json: ObjectMapper,
    ): PortalJoinListener = PortalJoinListener(PortalJoinService(core, writer), json)
}
