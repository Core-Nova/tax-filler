package bg.taxfiller.practice.event

import bg.taxfiller.practice.service.ProposalSweepService
import bg.taxfiller.practice.service.WaitingWork
import org.springframework.scheduling.annotation.Scheduled

/**
 * Runs the proposal sweep (expiry, reminders, renewal drafts; AF32) once a day at 07:30 Europe/Sofia. The sweep is
 * idempotent (`proposal_reminder`, `proposal_renewal`, the status itself), so a restart or two replicas send and make
 * nothing twice. Only exists when `taxfiller.practice.proposals.sweep-enabled` is true (the default); tests call the service.
 */
class ProposalSweepScheduler(
    private val sweep: ProposalSweepService,
    private val work: WaitingWork,
) {
    @Scheduled(cron = "\${taxfiller.practice.proposals.cron:0 30 7 * * *}", zone = "Europe/Sofia")
    fun tick() {
        sweep.runOnce()
    }

    /** V44, V47: signed work starts soon after a private person's withdrawal period ended or the client was cleared. */
    @Scheduled(cron = "\${taxfiller.practice.proposals.consumer-start-cron:0 15 * * * *}", zone = "Europe/Sofia")
    fun startWaiting() {
        work.runOnce()
    }
}
