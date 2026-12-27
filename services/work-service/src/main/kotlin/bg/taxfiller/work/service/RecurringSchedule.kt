package bg.taxfiller.work.service

import bg.taxfiller.web.ProblemException
import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.DeadlineSource
import bg.taxfiller.work.model.FeatureFlags
import bg.taxfiller.work.model.RuleDeadline
import org.slf4j.LoggerFactory
import org.springframework.dao.DataAccessException
import java.util.UUID

/** The calendars of one sweep, each country year read once for all firms. */
class RememberedDeadlines(
    private val source: DeadlineSource,
) : DeadlineSource {
    private val years = mutableMapOf<Int, List<RuleDeadline>>()

    override fun deadlines(
        year: Int,
        bearerToken: String?,
    ): List<RuleDeadline> = years.getOrPut(year) { source.deadlines(year, bearerToken) }
}

/**
 * Makes the recurring jobs without anyone asking (TX04, flags `firm.recurring_work` and `firm.recurring_schedule`, both read per
 * firm). [sweep] runs the same generation as `POST /v1/job-templates/generate` for every firm with an active template, as the
 * system and with the service's own token for the rule packs. A second pass, a second replica or a member's own
 * request makes nothing twice (the ledger `recurring_job`). A firm whose generation fails is left for the next pass and
 * the others go on. Nobody outside the firm hears of it: a job's documents are asked for by a member.
 */
class RecurringSchedule(
    core: RecordCore,
    private val ports: RecurringPorts,
    private val generator: RecurringJobGenerator,
) {
    private val transactions = core.transactions
    private val log = LoggerFactory.getLogger(RecurringSchedule::class.java)

    /** One pass; returns how many jobs were made. */
    fun sweep(): Int {
        val firms = transactions.withoutFirm { ports.store.firmsWithTemplates() }.filter(::on)
        val calendars = RememberedDeadlines(ports.source)
        return firms.sumOf { generate(it, calendars) }
    }

    private fun on(firmId: UUID): Boolean =
        listOf(FeatureFlags.RECURRING_WORK, FeatureFlags.RECURRING_SCHEDULE).all { ports.flags.enabled(it, firmId.toString(), emptySet()) }

    private fun generate(
        firmId: UUID,
        calendars: DeadlineSource,
    ): Int =
        try {
            generator
                .generate(Caller.system(firmId), null, null, calendars)
                .second.created
        } catch (e: ProblemException) {
            log.warn("recurring work not generated for a firm, tried again at the next pass: {}", e.code)
            0
        } catch (e: DataAccessException) {
            log.warn("recurring work not generated for a firm, tried again at the next pass: {}", e.javaClass.simpleName)
            0
        }
}
