package bg.taxfiller.practice.config

import bg.taxfiller.practice.event.PracticeEventRecorder
import bg.taxfiller.practice.model.FeatureFlags
import bg.taxfiller.practice.repository.JdbcLegalDetailsStore
import bg.taxfiller.practice.repository.JdbcPoaApprovals
import bg.taxfiller.practice.repository.JdbcPortalSigners
import bg.taxfiller.practice.repository.LegalDetailsStore
import bg.taxfiller.practice.repository.MemberDirectory
import bg.taxfiller.practice.repository.PoaApprovals
import bg.taxfiller.practice.repository.ProposalFlow
import bg.taxfiller.practice.service.FirmTransactions
import bg.taxfiller.practice.service.LegalDetailsService
import bg.taxfiller.practice.service.MemberNotices
import bg.taxfiller.practice.service.PoaNotices
import bg.taxfiller.practice.service.PoaPortalSide
import bg.taxfiller.practice.service.PoaTexts
import bg.taxfiller.practice.service.PortalEntityService
import bg.taxfiller.practice.service.PortalPoaParts
import bg.taxfiller.practice.service.PortalPoaService
import bg.taxfiller.practice.service.RecordCore
import bg.taxfiller.practice.service.RecordStore
import bg.taxfiller.practice.service.SigningNotices
import bg.taxfiller.records.AccessProjection
import bg.taxfiller.web.authz.PermissionGuard
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.simple.JdbcClient
import java.time.Clock

/** The firm's legal details and the full text of powers of attorney with the client's approval (V45, `portal.journey`). */
@Configuration
class PoaTextConfig {
    @Bean
    fun legalDetailsStore(jdbc: JdbcClient): LegalDetailsStore = JdbcLegalDetailsStore(jdbc)

    @Bean
    fun legalDetailsService(
        store: LegalDetailsStore,
        transactions: FirmTransactions,
        flags: FeatureFlags,
        clock: Clock,
    ): LegalDetailsService = LegalDetailsService(store, transactions, flags, clock)

    @Bean
    fun poaApprovals(jdbc: JdbcClient): PoaApprovals = JdbcPoaApprovals(jdbc)

    @Bean
    fun poaTexts(
        store: RecordStore,
        details: LegalDetailsStore,
        approvals: PoaApprovals,
        signers: JdbcPortalSigners,
        flags: FeatureFlags,
    ): PoaTexts = PoaTexts(store, details, approvals, signers, flags)

    @Bean
    fun poaPortalSide(
        texts: PoaTexts,
        notices: SigningNotices,
    ): PoaPortalSide = PoaPortalSide(texts, notices)

    @Bean
    fun memberNotices(
        flow: ProposalFlow,
        projection: AccessProjection,
        members: MemberDirectory,
        events: PracticeEventRecorder,
    ): MemberNotices = MemberNotices(flow, projection, members, events)

    @Bean
    @Suppress("LongParameterList") // wiring: every collaborator is a bean
    fun portalPoaParts(
        texts: PoaTexts,
        approvals: PoaApprovals,
        notices: MemberNotices,
        entities: PortalEntityService,
        flags: FeatureFlags,
        guard: PermissionGuard,
    ): PortalPoaParts = PortalPoaParts(texts, approvals, PoaNotices(notices), entities, flags, guard)

    @Bean
    fun portalPoaService(
        core: RecordCore,
        parts: PortalPoaParts,
    ): PortalPoaService = PortalPoaService(core, parts)
}
