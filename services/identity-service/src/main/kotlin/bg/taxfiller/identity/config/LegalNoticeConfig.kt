package bg.taxfiller.identity.config

import bg.taxfiller.identity.event.NotifyLegalChangeNotifier
import bg.taxfiller.identity.model.ConsentCatalogue
import bg.taxfiller.identity.model.FeatureFlags
import bg.taxfiller.identity.model.LegalCatalogue
import bg.taxfiller.identity.repository.LegalChangeNoticeRepository
import bg.taxfiller.identity.service.AccountantNoticeAudience
import bg.taxfiller.identity.service.ConsentNoticeAudience
import bg.taxfiller.identity.service.LegalChangeNoticeService
import bg.taxfiller.identity.service.LegalChangeNotifier
import bg.taxfiller.identity.service.LegalNoticeSettings
import bg.taxfiller.identity.service.NoticeAudience
import bg.taxfiller.messaging.CommandPublisher
import com.fasterxml.jackson.databind.ObjectMapper
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.dao.DataAccessException
import org.springframework.scheduling.annotation.EnableScheduling
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.transaction.TransactionException

/** V07: the `terms_changed` e-mail: how it is asked for (`notify.email.requested`) and the settings of the service. */
@Configuration
class LegalNoticeConfig {
    @Bean
    fun legalChangeNotifier(
        @Qualifier("notifyPublisher") publisher: CommandPublisher,
        json: ObjectMapper,
        props: IdentityProperties,
    ): LegalChangeNotifier = NotifyLegalChangeNotifier(publisher, json, props)

    @Bean
    fun legalNoticeSettings(props: IdentityProperties): LegalNoticeSettings =
        LegalNoticeSettings(props.legalNotices.leadDays, props.legalNotices.batchSize)

    @Bean
    fun consentNoticeAudience(
        catalogue: ConsentCatalogue,
        notices: LegalChangeNoticeRepository,
    ): NoticeAudience = ConsentNoticeAudience(catalogue, notices)

    /** V46: partners and individual accountants, about the accountant terms and the data processing addendum. */
    @Bean
    fun accountantNoticeAudience(
        legal: LegalCatalogue,
        notices: LegalChangeNoticeRepository,
    ): NoticeAudience = AccountantNoticeAudience(legal, notices)
}

/** Runs the notice on a timer, every replica (the claim keeps them from telling an account twice), with the flag on. */
class LegalChangeNoticeJob(
    private val service: LegalChangeNoticeService,
    private val flags: FeatureFlags,
) {
    private val log = LoggerFactory.getLogger(LegalChangeNoticeJob::class.java)

    @Scheduled(fixedDelayString = "\${taxfiller.identity.legal-notices.interval:PT1H}", initialDelayString = "PT2M")
    fun tick() {
        if (!flags.enabled(FeatureFlags.EMAIL_TERMS_CHANGED)) return
        try {
            service.sendDue()
        } catch (e: DataAccessException) {
            log.warn("legal change notice run failed error={}", e.javaClass.simpleName)
        } catch (e: TransactionException) {
            log.warn("legal change notice run failed error={}", e.javaClass.simpleName)
        }
    }
}

@Configuration
@EnableScheduling
@ConditionalOnProperty(prefix = "taxfiller.identity.legal-notices", name = ["enabled"], havingValue = "true", matchIfMissing = true)
class LegalChangeNoticeJobConfig {
    @Bean
    fun legalChangeNoticeJob(
        service: LegalChangeNoticeService,
        flags: FeatureFlags,
    ): LegalChangeNoticeJob = LegalChangeNoticeJob(service, flags)
}
