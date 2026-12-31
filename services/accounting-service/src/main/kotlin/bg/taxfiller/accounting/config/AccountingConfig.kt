package bg.taxfiller.accounting.config

import bg.taxfiller.accounting.event.AccountingEventRecorder
import bg.taxfiller.accounting.mapper.RecordRowMapper
import bg.taxfiller.accounting.mapper.RequestMapper
import bg.taxfiller.accounting.mapper.TypedPatch
import bg.taxfiller.accounting.mapper.profile.ProfileDtoMapper
import bg.taxfiller.accounting.model.ActiveFirmSource
import bg.taxfiller.accounting.model.EntityDirectory
import bg.taxfiller.accounting.model.RecordTypes
import bg.taxfiller.accounting.model.profile.ProfileData
import bg.taxfiller.accounting.repository.ClientStatusStore
import bg.taxfiller.accounting.repository.EntityRecordStore
import bg.taxfiller.accounting.repository.ErasureStore
import bg.taxfiller.accounting.repository.JdbcClientStatusRepository
import bg.taxfiller.accounting.repository.JdbcErasureRepository
import bg.taxfiller.accounting.repository.JdbcMemberRepository
import bg.taxfiller.accounting.repository.JdbcSettingRepository
import bg.taxfiller.accounting.repository.corporate.CorporateYearStore
import bg.taxfiller.accounting.repository.profile.JdbcProfileRepository
import bg.taxfiller.accounting.repository.profile.ProfileStore
import bg.taxfiller.accounting.repository.vat.EntryStore
import bg.taxfiller.accounting.repository.vat.PeriodStore
import bg.taxfiller.accounting.service.ClientLookup
import bg.taxfiller.accounting.service.FirmTransactions
import bg.taxfiller.accounting.service.IdempotentCreates
import bg.taxfiller.accounting.service.RecordAccessService
import bg.taxfiller.accounting.service.RecordKindCatalogue
import bg.taxfiller.accounting.service.RecordSupport
import bg.taxfiller.accounting.service.SettingService
import bg.taxfiller.accounting.service.profile.ErasureService
import bg.taxfiller.accounting.service.profile.ErasureSources
import bg.taxfiller.accounting.service.profile.ProfileService
import bg.taxfiller.accounting.service.profile.Retention
import bg.taxfiller.accounting.service.profile.RetentionYears
import bg.taxfiller.security.authz.ResourceOwnerLoader
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.simple.JdbcClient
import java.time.Clock

/** Accounting profiles, the firm's settings, the erasure, and what every record shares. */
@Configuration
class AccountingConfig {
    @Bean
    fun requestMapper(json: ObjectMapper): RequestMapper = RequestMapper(json)

    @Bean
    fun profileDtoMapper(requests: RequestMapper): ProfileDtoMapper = ProfileDtoMapper(requests)

    @Bean
    fun profileRows(json: ObjectMapper): RecordRowMapper<ProfileData> = RecordRowMapper(json, ProfileData::class.java)

    @Bean
    fun profileStore(jdbc: JdbcClient): ProfileStore = JdbcProfileRepository(jdbc)

    @Bean
    fun clientStatusStore(jdbc: JdbcClient): ClientStatusStore = JdbcClientStatusRepository(jdbc)

    @Bean
    fun settingService(
        jdbc: JdbcClient,
        support: RecordSupport,
    ): SettingService = SettingService(JdbcSettingRepository(jdbc), JdbcMemberRepository(jdbc), support)

    @Bean
    fun recordKindCatalogue(): RecordKindCatalogue = RecordKindCatalogue()

    @Bean
    @Suppress("LongParameterList") // wiring only
    fun recordAccessService(
        profiles: ProfileStore,
        periods: PeriodStore,
        entries: EntryStore,
        payroll: PayrollTablesOf,
        books: BookTablesOf,
        corporate: CorporateYearStore,
        transactions: FirmTransactions,
        activeFirm: ActiveFirmSource,
    ): ResourceOwnerLoader =
        RecordAccessService(
            vat(profiles, periods, entries) + tables(payroll.byType() + books.byType()) +
                (RecordTypes.CORPORATE_YEAR to lookup(corporate)),
            transactions,
            activeFirm,
        )

    private fun vat(
        profiles: ProfileStore,
        periods: PeriodStore,
        entries: EntryStore,
    ): Map<String, ClientLookup> =
        mapOf(
            RecordTypes.PROFILE to lookup(profiles),
            RecordTypes.VAT_PERIOD to lookup(periods),
            RecordTypes.VAT_ENTRY to ClientLookup { firm, id -> entries.find(firm, id)?.clientId },
        )

    private fun tables(byType: Map<String, EntityRecordStore>) = byType.mapValues { lookup(it.value) }

    private fun lookup(store: EntityRecordStore) = ClientLookup { firm, id -> store.find(firm, id)?.clientId }

    @Bean
    @Suppress("LongParameterList") // wiring only
    fun profileService(
        store: ProfileStore,
        rows: RecordRowMapper<ProfileData>,
        entities: EntityDirectory,
        support: RecordSupport,
        creates: IdempotentCreates,
        events: AccountingEventRecorder,
        json: ObjectMapper,
    ): ProfileService = ProfileService(store, rows, entities, support, creates, TypedPatch(json, ProfileData::class.java), events)

    @Bean
    fun erasureStore(jdbc: JdbcClient): ErasureStore = JdbcErasureRepository(jdbc)

    /** How long the books and payroll are kept: read by the erasure of one entity and by that of a client group (V48). */
    @Bean
    fun retention(
        statuses: ClientStatusStore,
        erasure: ErasureStore,
        props: AccountingProperties,
        clock: Clock,
    ): Retention = Retention(statuses, erasure, RetentionYears(props.retention.years, props.retention.payrollYears), clock)

    @Bean
    fun erasureService(
        profiles: ProfileStore,
        erasure: ErasureStore,
        support: RecordSupport,
        events: AccountingEventRecorder,
        retention: Retention,
    ): ErasureService = ErasureService(ErasureSources(profiles, erasure), support, events, retention)
}
