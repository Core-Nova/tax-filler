package bg.taxfiller.identity.service

import bg.taxfiller.identity.entity.InactiveAccountEntity
import bg.taxfiller.identity.mapper.PurgeAuditMapper
import bg.taxfiller.identity.model.InactivityPurgeSettings
import bg.taxfiller.identity.model.InactivityRun
import bg.taxfiller.identity.model.PurgeOutcome
import bg.taxfiller.identity.repository.AccountErasureRepository
import bg.taxfiller.identity.repository.InactiveAccountRepository
import bg.taxfiller.security.authz.DecisionRecorder
import bg.taxfiller.web.ProblemException
import org.slf4j.LoggerFactory
import org.springframework.dao.DataAccessException
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.TransactionException
import org.springframework.transaction.support.TransactionTemplate
import java.time.Clock
import java.time.Instant
import java.time.ZoneId
import java.util.UUID

/** V17: the collaborators of the purge besides the clock and the settings (a parameter object, code guideline 2). */
data class InactivityPurgePorts(
    val accounts: InactiveAccountRepository,
    val erasureRows: AccountErasureRepository,
    val erasure: AccountErasureService,
    val notifier: InactivityNotifier,
    val audit: DecisionRecorder,
    val metrics: InactivityMetrics = InactivityMetrics.NONE,
)

/**
 * V17 (Art. 5(1)(e) GDPR, storage limitation): deletes accounts nobody used for [InactivityPurgeSettings.periodDays],
 * after a warning e-mail [InactivityPurgeSettings.warningDays] before. One run: (1) warnings of accounts used since, or
 * no longer purgeable, end; (2) accounts due are warned once each (the claim and the outbox row share a transaction);
 * (3) warned accounts whose day has come and that stayed unused are deleted through the same path as "Delete my account"
 * ([AccountErasureService]: `user.deleted`, every service erases), each in its own transaction under a row lock, with an
 * audit record naming the system as the one who acted. Staff, firm members, owners of unclaimed clients, unverified and
 * locked accounts are never chosen (counted as held). At most [InactivityPurgeSettings.batchSize] warnings and as many
 * deletions per run. Logs and metrics carry counts only.
 */
class InactiveAccountPurgeService(
    private val ports: InactivityPurgePorts,
    transactions: PlatformTransactionManager,
    private val clock: Clock,
    private val settings: InactivityPurgeSettings,
) {
    private val log = LoggerFactory.getLogger(InactiveAccountPurgeService::class.java)
    private val tx = TransactionTemplate(transactions)

    /** One pass; answers what it did. */
    fun run(): InactivityRun {
        val now = clock.instant()
        val cancelled = ports.accounts.cancelResumed()
        val warned = ports.accounts.toWarn(settings.warnFrom(now), settings.batchSize).count { warn(it, now) }
        val due = ports.accounts.dueForDeletion(now, settings.cutoff(now), settings.batchSize)
        val outcomes = due.map { delete(it, now) }
        val deleted = outcomes.count { it == PurgeOutcome.DELETED }
        val skipped = outcomes.count { it == PurgeOutcome.SKIPPED }
        ports.metrics.counted(PurgeOutcome.CANCELLED, cancelled)
        ports.metrics.counted(PurgeOutcome.WARNED, warned)
        ports.metrics.counted(PurgeOutcome.DELETED, deleted)
        ports.metrics.counted(PurgeOutcome.SKIPPED, skipped)
        ports.metrics.counted(PurgeOutcome.FAILED, outcomes.count { it == PurgeOutcome.FAILED })
        ports.metrics.held(ports.accounts.heldCounts(settings.cutoff(now)))
        if (cancelled + warned + deleted + skipped > 0) {
            log.info("inactivity purge cancelled={} warned={} deleted={} skipped={}", cancelled, warned, deleted, skipped)
        }
        return InactivityRun(cancelled, warned, deleted, skipped)
    }

    /** Claims the warning and asks for the e-mail in one transaction; false when another run claimed it or it failed. */
    private fun warn(
        account: InactiveAccountEntity,
        now: Instant,
    ): Boolean {
        val deleteAfter = settings.deleteAfter(now, account.lastActivity)
        return attempt(account.userId) {
            val claimed = ports.accounts.claimWarning(account.userId, now, deleteAfter)
            if (claimed) ports.notifier.warn(account.userId, account.email, deleteAfter.atZone(ZONE).toLocalDate())
            if (claimed) PurgeOutcome.WARNED else PurgeOutcome.SKIPPED
        } == PurgeOutcome.WARNED
    }

    /** Deletes one warned account when it is still due under the lock; the audit record joins the same transaction. */
    private fun delete(
        userId: UUID,
        now: Instant,
    ): PurgeOutcome =
        attempt(userId) {
            if (!ports.accounts.lockDue(userId, now, settings.cutoff(now))) return@attempt PurgeOutcome.SKIPPED
            val account = ports.erasureRows.find(userId) ?: return@attempt PurgeOutcome.SKIPPED
            ports.erasure.erase(account, now)
            ports.audit.record(PurgeAuditMapper.deletion(UUID.randomUUID(), userId, now))
            PurgeOutcome.DELETED
        }

    /** Runs [block] in a transaction of its own; a refusal of the erasure is a skip, a failed write a failure. */
    private fun attempt(
        userId: UUID,
        block: () -> PurgeOutcome,
    ): PurgeOutcome =
        try {
            tx.execute { block() } ?: PurgeOutcome.FAILED
        } catch (e: ProblemException) {
            log.info("inactivity purge skipped user={} code={}", userId, e.code)
            PurgeOutcome.SKIPPED
        } catch (e: DataAccessException) {
            failed(userId, e)
        } catch (e: TransactionException) {
            failed(userId, e)
        } catch (e: IllegalStateException) {
            // a decision record that could not be written (DecisionRecorder throws): nothing is deleted without its audit
            failed(userId, e)
        }

    private fun failed(
        userId: UUID,
        e: Exception,
    ): PurgeOutcome {
        log.warn("inactivity purge step failed user={} error={}", userId, e.javaClass.simpleName)
        return PurgeOutcome.FAILED
    }

    private companion object {
        val ZONE: ZoneId = ZoneId.of("Europe/Sofia")
    }
}
