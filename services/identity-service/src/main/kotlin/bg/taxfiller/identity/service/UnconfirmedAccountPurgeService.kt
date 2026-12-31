package bg.taxfiller.identity.service

import bg.taxfiller.identity.model.PurgeOutcome
import bg.taxfiller.identity.model.UnconfirmedPurgeSettings
import bg.taxfiller.identity.model.UnconfirmedRun
import bg.taxfiller.identity.repository.UnconfirmedAccountRepository
import org.slf4j.LoggerFactory
import java.time.Clock

/** V49: counts of the purge by outcome (Micrometer in production). */
fun interface UnconfirmedPurgeCounter {
    fun counted(
        outcome: PurgeOutcome,
        count: Int,
    )
}

/**
 * V49 (Art. 5(1)(e) GDPR; review L2-14): deletes accounts whose address was not confirmed within
 * [UnconfirmedPurgeSettings.periodDays]: the address may be someone else's who never signed up. Nobody is warned: the only
 * address is the unconfirmed one. Each goes through [PurgeSteps] under a row lock, checked again there
 * ([UnconfirmedAccountRepository.lockDue]). At most [UnconfirmedPurgeSettings.batchSize] per run; logs carry counts.
 */
class UnconfirmedAccountPurgeService(
    private val accounts: UnconfirmedAccountRepository,
    private val steps: PurgeSteps,
    private val counter: UnconfirmedPurgeCounter,
    private val clock: Clock,
    private val settings: UnconfirmedPurgeSettings,
) {
    private val log = LoggerFactory.getLogger(UnconfirmedAccountPurgeService::class.java)

    /** One pass; answers what it did. */
    fun run(): UnconfirmedRun {
        val now = clock.instant()
        val cutoff = settings.cutoff(now)
        val outcomes =
            accounts.due(cutoff, now, settings.batchSize).map { id ->
                steps.delete(id, now) { accounts.lockDue(id, cutoff, now) }
            }
        outcomes.groupingBy { it }.eachCount().forEach(counter::counted)
        val run = UnconfirmedRun(outcomes.count { it == PurgeOutcome.DELETED }, outcomes.count { it == PurgeOutcome.SKIPPED })
        if (outcomes.isNotEmpty()) log.info("unconfirmed account purge deleted={} skipped={}", run.deleted, run.skipped)
        return run
    }
}
