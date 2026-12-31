package bg.taxfiller.identity.service

import bg.taxfiller.identity.entity.NoticeRecipientEntity
import bg.taxfiller.identity.model.LegalDocument
import bg.taxfiller.identity.model.NoticePeriod
import bg.taxfiller.identity.repository.LegalChangeNoticeRepository
import org.slf4j.LoggerFactory
import org.springframework.dao.DataAccessException
import org.springframework.stereotype.Service
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.TransactionException
import org.springframework.transaction.support.TransactionTemplate
import java.lang.reflect.UndeclaredThrowableException
import java.time.Clock
import java.time.LocalDate
import java.time.ZoneId

/** V07: how early the notice goes ([leadDays] before the day a version applies) and how many accounts a query reads. */
data class LegalNoticeSettings(
    val leadDays: Long = 14,
    val batchSize: Int = 200,
)

/**
 * V07: tells every account by e-mail, [LegalNoticeSettings.leadDays] days before, that a new version of a
 * required legal document applies from its date: every version of the terms, a material one of the privacy notice
 * ([bg.taxfiller.identity.model.LegalDocument.announced]). V46: firms' partners and individual accountants are told the
 * same way about a material version of their documents, 30 days before ([LegalDocument.noticeDays]); who is told about
 * what is an [NoticeAudience]. Runs from the first day of that window up to the
 * day itself (a version published late is announced at once, and V16: then applies to the account 14 days after its
 * e-mail, the day the e-mail names, see [NoticePeriod]). Each account is told once per document and version: the
 * claim (`legal_change_notice`) and the publish share one transaction; a publish that fails rolls the claim back and ends
 * the run, the next run tries again. Accounts that already accepted the version are not told. Logs carry counts only.
 */
@Service
class LegalChangeNoticeService(
    private val notices: LegalChangeNoticeRepository,
    private val audiences: List<NoticeAudience>,
    private val notifier: LegalChangeNotifier,
    transactions: PlatformTransactionManager,
    private val clock: Clock,
    private val settings: LegalNoticeSettings,
) {
    private val log = LoggerFactory.getLogger(LegalChangeNoticeService::class.java)
    private val tx = TransactionTemplate(transactions)

    /** Sends what is due today; answers how many accounts were told. */
    fun sendDue(): Int {
        val today = clock.instant().atZone(ZONE).toLocalDate()
        return audiences.sumOf { audience -> audience.documents().filter { announced(it, today) }.sumOf { notifyAll(audience, it) } }
    }

    /** A document with a version to announce and a date, and today is in the notice window. */
    private fun announced(
        document: LegalDocument,
        today: LocalDate,
    ): Boolean {
        val effective = document.effective ?: return false
        val opens = effective.minusDays(maxOf(settings.leadDays, document.noticeDays))
        return document.announced && !today.isBefore(opens) && !today.isAfter(effective)
    }

    private fun notifyAll(
        audience: NoticeAudience,
        document: LegalDocument,
    ): Int {
        var told = 0
        while (true) {
            val batch = audience.due(document, settings.batchSize)
            val sent = batch.count { notifyOne(it, document) }
            told += sent
            if (sent < batch.size || batch.size < settings.batchSize) break
        }
        if (told > 0) log.info("legal change notices sent document={} version={} count={}", document.key, document.version, told)
        return told
    }

    /** Claims and publishes for one account in one transaction; false when it was claimed elsewhere or the publish failed. */
    private fun notifyOne(
        recipient: NoticeRecipientEntity,
        document: LegalDocument,
    ): Boolean {
        val effective = document.effective ?: return false
        val now = clock.instant()
        // V16: never less than the document's notice (14 days, V46: 30); an account told late is told (and asked) the later day
        val appliesOn = NoticePeriod.appliesOn(effective, now.atZone(ZONE).toLocalDate(), document.noticeDays)
        return try {
            tx.execute {
                val claimed = notices.claim(recipient.userId, document.key, document.version, now)
                if (claimed) notifier.newVersion(recipient, document.key, document.version, appliesOn)
                claimed
            } ?: false
        } catch (e: DataAccessException) {
            notPublished(recipient, e)
            false
        } catch (e: TransactionException) {
            notPublished(recipient, e)
            false
        } catch (e: UndeclaredThrowableException) {
            // the messaging client's checked failures (IOException, JetStreamApiException) arrive wrapped by TransactionTemplate
            notPublished(recipient, e)
            false
        }
    }

    private fun notPublished(
        recipient: NoticeRecipientEntity,
        e: Exception,
    ) {
        log.warn("legal change notice not published user={} error={}", recipient.userId, e.javaClass.simpleName)
    }

    private companion object {
        val ZONE: ZoneId = ZoneId.of("Europe/Sofia")
    }
}
