package bg.taxfiller.audit.event

import bg.taxfiller.audit.service.ChainVerificationService
import bg.taxfiller.audit.service.RetentionService
import org.slf4j.LoggerFactory
import org.springframework.scheduling.annotation.Scheduled
import java.time.Clock
import java.time.LocalDate
import java.time.ZoneOffset

/** The nightly jobs: verify yesterday's chain (UTC) and purge days past the retention period. Logs counts and codes only. */
class AuditJobs(
    private val verifier: ChainVerificationService,
    private val retention: RetentionService,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(AuditJobs::class.java)

    @Scheduled(cron = "\${taxfiller.audit.jobs.verify-cron:0 30 1 * * *}", zone = "UTC")
    fun verifyYesterday() {
        val day = LocalDate.ofInstant(clock.instant(), ZoneOffset.UTC).minusDays(1)
        val report = verifier.verify(day)
        if (report.ok) {
            log.info("audit chain {} ok, {} records", day, report.records)
        } else {
            log.error("audit chain {} BROKEN at seq {}: {}", day, report.brokenAtSeq, report.problem?.code)
        }
    }

    @Scheduled(cron = "\${taxfiller.audit.jobs.retention-cron:0 0 3 * * *}", zone = "UTC")
    fun purge() {
        val result = retention.purge()
        log.info(
            "audit retention: {} records and {} erased subjects before {} removed",
            result.records,
            result.erasedSubjects,
            result.cutoff,
        )
    }
}
