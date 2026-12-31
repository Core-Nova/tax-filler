package bg.taxfiller.practice.config

import bg.taxfiller.practice.client.HttpSelfSignups
import bg.taxfiller.practice.event.PracticeEventRecorder
import bg.taxfiller.practice.event.SelfSignupListener
import bg.taxfiller.practice.model.ConsumerTerms
import bg.taxfiller.practice.model.FeatureFlags
import bg.taxfiller.practice.model.RecordDataShape
import bg.taxfiller.practice.model.SelfSignups
import bg.taxfiller.practice.repository.BrandingStore
import bg.taxfiller.practice.repository.JdbcPortalSigners
import bg.taxfiller.practice.repository.JdbcPublicPageStore
import bg.taxfiller.practice.repository.JdbcSelfSignupStore
import bg.taxfiller.practice.repository.LegalDetailsStore
import bg.taxfiller.practice.repository.MemberDirectory
import bg.taxfiller.practice.repository.PublicPageStore
import bg.taxfiller.practice.service.FirmTransactions
import bg.taxfiller.practice.service.IndividualProposalService
import bg.taxfiller.practice.service.NewsConsentParts
import bg.taxfiller.practice.service.NewsConsentService
import bg.taxfiller.practice.service.PageReadiness
import bg.taxfiller.practice.service.PortalAccessAnnouncer
import bg.taxfiller.practice.service.PublicPageParts
import bg.taxfiller.practice.service.PublicPageService
import bg.taxfiller.practice.service.RecordCommandService
import bg.taxfiller.practice.service.RecordCore
import bg.taxfiller.practice.service.SelfSignupPeople
import bg.taxfiller.practice.service.SelfSignupRecords
import bg.taxfiller.practice.service.SelfSignupService
import bg.taxfiller.practice.service.SelfSignupSources
import bg.taxfiller.practice.service.SigningNotices
import bg.taxfiller.security.service.ClientCredentialsTokens
import bg.taxfiller.security.service.HttpTokenEndpoint
import bg.taxfiller.security.service.ServiceClientCredentials
import bg.taxfiller.web.authz.PermissionGuard
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.simple.JdbcClient
import java.time.Clock
import java.time.Duration

private val SIGNUP_CONNECT_TIMEOUT: Duration = Duration.ofSeconds(2)
private val SIGNUP_READ_TIMEOUT: Duration = Duration.ofSeconds(5)

/**
 * The individual client journey in practice-service: the firm's public page and the individual proposal (AF56, AF62,
 * `portal.public_page`), the self sign-up consumer and its identity read (AF56, `portal.self_signup`), and the notices to
 * sign (AF59, `portal.journey`; the powers of attorney themselves are in [PoaTextConfig]).
 */
@Configuration
class PublicPageConfig {
    @Bean
    fun publicPageStore(
        jdbc: JdbcClient,
        json: ObjectMapper,
    ): PublicPageStore = JdbcPublicPageStore(jdbc, json)

    @Bean
    fun selfSignupStore(jdbc: JdbcClient): JdbcSelfSignupStore = JdbcSelfSignupStore(jdbc)

    @Bean
    fun portalSigners(jdbc: JdbcClient): JdbcPortalSigners = JdbcPortalSigners(jdbc)

    @Bean
    @Suppress("LongParameterList") // wiring: every collaborator is a bean
    fun publicPageParts(
        store: PublicPageStore,
        branding: BrandingStore,
        members: MemberDirectory,
        flags: FeatureFlags,
        readiness: PageReadiness,
        terms: ConsumerTerms,
    ): PublicPageParts = PublicPageParts(store, branding, members, flags, readiness, terms)

    @Bean
    fun pageReadiness(details: LegalDetailsStore): PageReadiness = PageReadiness(details)

    @Bean
    fun publicPageService(
        parts: PublicPageParts,
        transactions: FirmTransactions,
        clock: Clock,
    ): PublicPageService = PublicPageService(parts, transactions, clock)

    @Bean
    fun individualProposalService(
        core: RecordCore,
        commands: RecordCommandService,
        store: PublicPageStore,
        flags: FeatureFlags,
    ): IndividualProposalService = IndividualProposalService(core, commands, store, flags)

    @Bean
    fun signingNotices(
        signers: JdbcPortalSigners,
        events: PracticeEventRecorder,
        flags: FeatureFlags,
    ): SigningNotices = SigningNotices(signers, events, flags)

    @Bean
    @Suppress("LongParameterList") // wiring: every collaborator is a bean
    fun newsConsentService(
        core: RecordCore,
        consents: JdbcSelfSignupStore,
        contacts: JdbcPortalSigners,
        guard: PermissionGuard,
        flags: FeatureFlags,
        props: PracticeProperties,
    ): NewsConsentService = NewsConsentService(core, NewsConsentParts(consents, contacts, guard, flags, props.selfSignup.newsTextVersion))

    /** identity-service's sign-up read with this service's machine token; no secret configured: every read is unavailable. */
    @Bean
    fun selfSignups(
        props: PracticeProperties,
        clock: Clock,
    ): SelfSignups {
        val client = props.serviceClient
        val tokens =
            if (client.clientSecret.isBlank()) {
                null
            } else {
                ClientCredentialsTokens(
                    HttpTokenEndpoint(client.tokenUri),
                    ServiceClientCredentials(client.clientId, client.clientSecret),
                    SIGNUPS_SCOPE,
                    clock,
                )
            }
        return HttpSelfSignups(timedRestClient(props.identityUrl, SIGNUP_CONNECT_TIMEOUT, SIGNUP_READ_TIMEOUT), tokens)
    }

    @Bean
    @Suppress("LongParameterList") // wiring: every collaborator is a bean
    fun selfSignupRecords(
        core: RecordCore,
        shape: RecordDataShape,
        events: PracticeEventRecorder,
        announcer: PortalAccessAnnouncer,
        members: MemberDirectory,
        consents: JdbcSelfSignupStore,
        props: PracticeProperties,
    ): SelfSignupRecords {
        val people = SelfSignupPeople(members, consents, props.selfSignup.newsTextVersion)
        return SelfSignupRecords(core.store, shape, events, announcer, people, core.clock)
    }

    @Bean
    @Suppress("LongParameterList") // wiring: every collaborator is a bean
    fun selfSignupService(
        store: JdbcSelfSignupStore,
        pages: PublicPageStore,
        identity: SelfSignups,
        flags: FeatureFlags,
        records: SelfSignupRecords,
        transactions: FirmTransactions,
        clock: Clock,
        readiness: PageReadiness,
    ): SelfSignupService = SelfSignupService(SelfSignupSources(store, pages, identity, flags, readiness), records, transactions, clock)

    @Bean
    fun selfSignupListener(
        service: SelfSignupService,
        json: ObjectMapper,
    ): SelfSignupListener = SelfSignupListener(service, json)

    private companion object {
        /** identity's scope for `GET /v1/internal/self-signups/{signupId}` (its `aud` is identity-service). */
        const val SIGNUPS_SCOPE = "signups:read"
    }
}
