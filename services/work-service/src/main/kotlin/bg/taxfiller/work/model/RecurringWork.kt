package bg.taxfiller.work.model

import bg.taxfiller.records.StateMachine
import bg.taxfiller.records.Tone
import bg.taxfiller.records.Transition
import java.time.LocalDate
import java.time.YearMonth
import java.util.UUID

/**
 * Job template of recurring work (AF08): active or paused (`pause`, `resume`). While active, generation makes its jobs
 * ahead for every engagement of its service. Firm-wide (no client group); every member reads it (`job.read`), writing
 * and moving it is `firm.manage`. Its due dates come from the rule pack's compliance calendar (`dueRule`), or from the
 * firm's own number of days after the period (`dueDaysAfterPeriod`, for work no rule sets): never from this code.
 */
object JobTemplateKind : RecordKind {
    const val ACTIVE = "active"
    const val PAUSED = "paused"

    const val NAME = "name"
    const val SERVICE_KEY = "serviceKey"
    const val RECURRENCE = "recurrence"
    const val DUE_RULE = "dueRule"
    const val DUE_DAYS = "dueDaysAfterPeriod"
    const val LEAD_DAYS = "leadDays"
    const val CHECKLIST = "checklist"
    const val TASKS = "tasks"

    /** Days ahead of the due date a job is made when the template names none. */
    const val DEFAULT_LEAD_DAYS = 45

    override val type = "job_template"
    override val table = RecordTables.JOB_TEMPLATE
    override val initialStatus = ACTIVE
    override val writePermission = WorkPermissions.FIRM_MANAGE

    override val machine =
        StateMachine<TransitionContext>(
            type,
            mapOf(ACTIVE to Tone.SUCCESS, PAUSED to Tone.NEUTRAL),
            listOf(
                Transition("pause", setOf(ACTIVE), PAUSED, WorkPermissions.FIRM_MANAGE),
                Transition("resume", setOf(PAUSED), ACTIVE, WorkPermissions.FIRM_MANAGE),
            ),
        )

    override fun clientOf(record: StoredRecord): UUID? = null
}

/** How often a template's work comes back; [code] is the wire value. */
enum class Recurrence(
    val code: String,
) {
    MONTHLY("monthly"),
    QUARTERLY("quarterly"),
    YEARLY("yearly"),
    ;

    /** Whether [period] (`2026-03`, `2026-Q1`, `2026`) is a period of this recurrence. */
    fun fits(period: String): Boolean = PATTERNS.getValue(this).matches(period)

    companion object {
        private val PATTERNS =
            mapOf(
                MONTHLY to Regex("^[0-9]{4}-(0[1-9]|1[0-2])$"),
                QUARTERLY to Regex("^[0-9]{4}-Q[1-4]$"),
                YEARLY to Regex("^[0-9]{4}$"),
            )

        fun of(code: String?): Recurrence? = entries.firstOrNull { it.code == code }
    }
}

/** One period of recurring work and the day it falls due. */
data class DuePeriod(
    val period: String,
    val due: LocalDate,
)

/**
 * The periods of a tax year for a template that names no rule: every month, quarter or the year, due a firm-chosen
 * number of days after the period ends. Calendar arithmetic only; nothing here is tax law.
 */
object RecurrencePeriods {
    private const val MONTHS = 12
    private const val MONTHS_PER_QUARTER = 3
    private const val QUARTERS = 4

    fun of(
        recurrence: Recurrence,
        year: Int,
        daysAfter: Int,
    ): List<DuePeriod> =
        when (recurrence) {
            Recurrence.MONTHLY -> (1..MONTHS).map { m -> due("%d-%02d".format(year, m), YearMonth.of(year, m), daysAfter) }
            Recurrence.QUARTERLY ->
                (1..QUARTERS).map { q -> due("$year-Q$q", YearMonth.of(year, q * MONTHS_PER_QUARTER), daysAfter) }
            Recurrence.YEARLY -> listOf(due(year.toString(), YearMonth.of(year, MONTHS), daysAfter))
        }

    private fun due(
        period: String,
        lastMonth: YearMonth,
        daysAfter: Int,
    ) = DuePeriod(period, lastMonth.atEndOfMonth().plusDays(daysAfter.toLong()))
}

/** An engagement of a service as the firm's jobs know it: the client group, the entity and the engagement id. */
data class EngagementSubject(
    val clientId: UUID,
    val entityId: UUID,
    val engagementId: UUID,
)

/**
 * What one generation made: jobs [created], periods that already had a job ([existing]), the active [templates] read,
 * and the rules named by a template that the rule packs of the years read do not hold ([missingRules], keys only).
 */
data class RecurringGenerated(
    val created: Int,
    val existing: Int,
    val templates: Int,
    val missingRules: List<String>,
)
