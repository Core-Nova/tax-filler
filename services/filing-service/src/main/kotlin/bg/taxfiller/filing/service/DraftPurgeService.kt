package bg.taxfiller.filing.service

import bg.taxfiller.filing.event.DraftEventRecorder
import bg.taxfiller.filing.model.DraftOutcome
import bg.taxfiller.filing.model.DraftPurgeSettings
import bg.taxfiller.filing.model.DraftRun
import bg.taxfiller.filing.model.StaleDraft
import bg.taxfiller.filing.repository.DraftPurgeRepository
import org.slf4j.LoggerFactory
import org.springframework.dao.DataAccessException
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.TransactionException
import org.springframework.transaction.support.TransactionTemplate
import java.time.Clock
import java.time.Instant
import java.time.ZoneId
import java.util.UUID

/** V17: counts of the draft purge (Micrometer in production). */
fun interface DraftPurgeMetrics {
    fun counted(
        outcome: DraftOutcome,
        count: Int,
    )

    companion object {
        val NONE = DraftPurgeMetrics { _, _ -> }
    }
}

/**
 * V17 (Art. 5(1)(e) GDPR, storage limitation): deletes a taxpayer's own unfinished returns that did not change for
 * [DraftPurgeSettings.periodDays], after a warning [DraftPurgeSettings.warningDays] before. filing-service sends no mail
 * and holds no account address: the warning is the outbox event `case.draft_expiring`, which notification-service turns
 * into the owner's e-mail (address from identity-service). One run: (1) warnings of returns changed since, or no longer
 * unfinished, end; (2) returns due are warned once each (claim and event share a transaction); (3) warned returns whose
 * day has come and that stayed unchanged are deleted, each in its own transaction under a row lock, with `case.deleted`.
 * A workspace's returns are never touched; the account and its other returns stay. Logs and metrics carry counts and ids.
 */
class DraftPurgeService(
    private val drafts: DraftPurgeRepository,
    private val events: DraftEventRecorder,
    transactions: PlatformTransactionManager,
    private val clock: Clock,
    private val settings: DraftPurgeSettings,
    private val metrics: DraftPurgeMetrics = DraftPurgeMetrics.NONE,
) {
    private val log = LoggerFactory.getLogger(DraftPurgeService::class.java)
    private val tx = TransactionTemplate(transactions)

    /** One pass; answers what it did. */
    fun run(): DraftRun {
        val now = clock.instant()
        val cancelled = drafts.cancelResumed(settings.statuses)
        val warned =
            drafts
                .toWarn(settings.warnFrom(now), settings.statuses, settings.batchSize)
                .map { warn(it, now) }
        val removed =
            drafts
                .dueForDeletion(now, settings.cutoff(now), settings.statuses, settings.batchSize)
                .map { delete(it, now) }
        val outcomes = warned + removed
        val run =
            DraftRun(
                cancelled = cancelled,
                warned = warned.count { it == DraftOutcome.WARNED },
                deleted = removed.count { it == DraftOutcome.DELETED },
                failed = outcomes.count { it == DraftOutcome.FAILED },
            )
        metrics.counted(DraftOutcome.CANCELLED, cancelled)
        DraftOutcome.entries.filter { it != DraftOutcome.CANCELLED }.forEach { o -> metrics.counted(o, outcomes.count { it == o }) }
        if (run.cancelled + run.warned + run.deleted + run.failed > 0) {
            log.info("draft purge cancelled={} warned={} deleted={} failed={}", run.cancelled, run.warned, run.deleted, run.failed)
        }
        return run
    }

    private fun warn(
        draft: StaleDraft,
        now: Instant,
    ): DraftOutcome {
        val deleteAfter = settings.deleteAfter(now, draft.lastChange)
        return attempt(draft.caseId) {
            if (!drafts.claimWarning(draft.caseId, now, deleteAfter)) return@attempt DraftOutcome.SKIPPED
            events.expiring(draft, deleteAfter.atZone(ZONE).toLocalDate())
            DraftOutcome.WARNED
        }
    }

    private fun delete(
        caseId: UUID,
        now: Instant,
    ): DraftOutcome =
        attempt(caseId) {
            val draft = drafts.lockDue(caseId, now, settings.cutoff(now), settings.statuses) ?: return@attempt DraftOutcome.SKIPPED
            if (!drafts.deleteCase(draft.caseId)) return@attempt DraftOutcome.SKIPPED
            events.deleted(draft)
            log.info("draft deleted case={} taxpayer={}", draft.caseId, draft.taxpayerId)
            DraftOutcome.DELETED
        }

    private fun attempt(
        caseId: UUID,
        block: () -> DraftOutcome,
    ): DraftOutcome =
        try {
            tx.execute { block() } ?: DraftOutcome.FAILED
        } catch (e: DataAccessException) {
            failed(caseId, e)
        } catch (e: TransactionException) {
            failed(caseId, e)
        }

    private fun failed(
        caseId: UUID,
        e: Exception,
    ): DraftOutcome {
        log.warn("draft purge step failed case={} error={}", caseId, e.javaClass.simpleName)
        return DraftOutcome.FAILED
    }

    private companion object {
        val ZONE: ZoneId = ZoneId.of("Europe/Sofia")
    }
}
