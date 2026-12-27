package bg.taxfiller.work.service

import bg.taxfiller.work.model.ClientStatuses
import bg.taxfiller.work.model.DeadlineSource
import bg.taxfiller.work.model.DeadlinesUnavailableException
import bg.taxfiller.work.model.FeatureFlags
import bg.taxfiller.work.model.ReturnJobPlan
import bg.taxfiller.work.model.StoredRecord
import bg.taxfiller.work.repository.ClientCaseStore
import bg.taxfiller.work.repository.ClientStatusStore
import org.slf4j.LoggerFactory
import java.util.UUID

/** What a job made from a signed proposal gets when it is a personal return (AF59); [NONE] makes nothing different. */
interface ReturnJobPlanner {
    /** The due date, case and hold of the job [seed] is for, or null when it is not a personal return (or the flag is off). */
    fun plan(
        firmId: UUID,
        seed: JobSeed,
    ): ReturnJobPlan?

    /** The job was made: its return's document request is synced. */
    fun made(job: StoredRecord)

    companion object {
        val NONE =
            object : ReturnJobPlanner {
                override fun plan(
                    firmId: UUID,
                    seed: JobSeed,
                ): ReturnJobPlan? = null

                override fun made(job: StoredRecord) = Unit
            }
    }
}

/** The settings of a personal return job: its catalogue service and the compliance calendar rule of its due date. */
data class ReturnJobSettings(
    val serviceKey: String,
    val dueRule: String,
)

/** What [PersonalReturnPlanner] reads. */
data class ReturnPlannerPorts(
    val deadlines: DeadlineSource,
    val cases: ClientCaseStore,
    val statuses: ClientStatusStore,
    val sync: ReturnRequestSync,
    val flags: FeatureFlags,
)

/**
 * [ReturnJobPlanner] of the individual client's journey (AF59, flag `portal.journey`, read per firm): a job of the
 * personal return service ([ReturnJobSettings.serviceKey]) for a year (the engagement's period starts with it) is due
 * on the date of the rule pack's [ReturnJobSettings.dueRule] for that year (tax-engine's deadlines, with the service's
 * own token: no person asks), carries the client group's case of that year when filing has announced one, and is held
 * (`holds: [aml]`) when the firm requires an AML file (`firm.aml_required`) and the client group is not a `client` yet in
 * practice's statuses. tax-engine not answering leaves the due date empty (logged with a code only); the job is still made.
 */
class PersonalReturnPlanner(
    private val settings: ReturnJobSettings,
    private val ports: ReturnPlannerPorts,
) : ReturnJobPlanner {
    private val log = LoggerFactory.getLogger(PersonalReturnPlanner::class.java)

    override fun plan(
        firmId: UUID,
        seed: JobSeed,
    ): ReturnJobPlan? {
        if (seed.serviceKey != settings.serviceKey) return null
        val firm = firmId.toString()
        if (!ports.flags.enabled(FeatureFlags.JOURNEY, firm, emptySet())) return null
        val year = seed.period?.take(YEAR_LENGTH)?.toIntOrNull()
        ports.cases.lockClient(firmId, seed.clientId)
        val case = year?.let { ports.cases.ofClientYear(firmId, seed.clientId, it).firstOrNull() }
        val held =
            ports.flags.enabled(FeatureFlags.AML_REQUIRED, firm, emptySet()) &&
                ports.statuses.status(firmId, seed.clientId) != ClientStatuses.CLIENT
        return ReturnJobPlan(year?.let(::dueOf), case?.caseId, held)
    }

    override fun made(job: StoredRecord) {
        val caseId = uuidIn(job.data, CASE_ID) ?: return
        ports.sync.schedule(job.firmId, caseId)
    }

    private fun dueOf(year: Int) =
        try {
            ports.deadlines
                .deadlines(year, null)
                .filter { it.ruleKey == settings.dueRule }
                .firstOrNull { it.period == null || it.period.startsWith(year.toString()) }
                ?.due
        } catch (_: DeadlinesUnavailableException) {
            log.warn("personal return due date unavailable reason=engine_unavailable")
            null
        }

    private companion object {
        const val YEAR_LENGTH = 4
        const val CASE_ID = "caseId"
    }
}
