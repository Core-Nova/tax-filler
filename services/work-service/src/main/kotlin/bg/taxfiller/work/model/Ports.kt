package bg.taxfiller.work.model

import bg.taxfiller.web.ProblemException
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.node.ObjectNode
import org.springframework.http.HttpStatus
import java.time.LocalDate
import java.util.UUID

/**
 * The contract shape of each record type's `data`: checks a merged edit against the type's `*Data` schema and returns
 * it normalised (known fields only, nulls left out). Throws [ValidationFailedException].
 */
fun interface RecordDataShape {
    fun normalise(
        type: String,
        data: JsonNode,
    ): ObjectNode
}

/** The active firm (`ws`) of the request being served, for code that runs before the handler (the record loader). */
fun interface ActiveFirmSource {
    fun current(): UUID?
}

/** Feature flags read through the shared flag client (libs/flags). [firmId] is the targeting key, [roles] the firm roles. */
fun interface FeatureFlags {
    fun enabled(
        key: String,
        firmId: String?,
        roles: Set<String>,
    ): Boolean

    companion object {
        /** The flag the whole service sits behind; off, every `/v1` route answers 404. */
        const val WORK = "firm.work"

        /** Deadlines made from tax-engine rule packs (`/deadlines/generate`); off until the `deadlines` section exists (AX11). */
        const val DEADLINE_GENERATION = "firm.deadline_generation"

        /** Penalty risk (AF42): generated deadlines carry the rule pack's fine, `sort=risk` and the risk score work; off, none of it. */
        const val PENALTY_RISK = "firm.penalty_risk"

        /** The firm templates library (AF38): task lists, checklists, messages and request lists; off, its routes answer 404. */
        const val TEMPLATES = "firm.templates"

        /** Capacity settings, budget alerts and money reports (AF36); off, the capacity settings routes answer 404 and no budget alert goes out. */
        const val REPORTS = "firm.reports"

        /** Absence cover (AF05): open tasks due during an absence go to the cover, and the member gets a hand-back summary. */
        const val ABSENCE_COVER = "firm.absence_cover"

        /**
         * Document requests per job (AF09): the checklist for the client, scheduled reminders, the job's "waiting on
         * client" kept by the arrivals, and the portal's request list. Off, requests work as before (by hand).
         */
        const val DOCUMENT_REQUESTS = "firm.document_requests"

        /** The firm calendar (AF16): meetings with invitations and reminders, and the merged calendar view; off, its routes answer 404 and nothing is sent. */
        const val CALENDAR = "firm.calendar"

        /** The client booking link (AF17): a portal contact books a free slot of their team as a calendar meeting; needs `firm.calendar` too; off, its routes answer 404. */
        const val BOOKING = "firm.booking"

        /** Time tracking (AF24): the timer, the firm's rounding, billable and cost rates and the value of time; off, those routes answer 404. */
        const val TIME_TRACKING = "firm.time_tracking"

        /**
         * Recurring work (AF08): job templates and the jobs generated ahead from them, due dates from the rule pack's
         * compliance calendar; off, the `/v1/job-templates` routes answer 404.
         */
        const val RECURRING_WORK = "firm.recurring_work"

        /** Registrations and certificates as records (TX14); off, `/v1/registrations` and `/v1/registration-types` answer 404. */
        const val REGISTRATIONS = "firm.registrations"

        /** The jobs of recurring work made by a sweep, also for engagements without a job yet (TX04); off, only on request. */
        const val RECURRING_SCHEDULE = "firm.recurring_schedule"

        /** Reminders of a firm's open deadlines (TX30): a sweep tells whoever does the work before the date and once after it. */
        const val DEADLINE_REMINDERS = "firm.deadline_reminders"

        /**
         * The ready-made services (TX04): job templates from the country's catalogue, `once` and `event` templates started for a
         * client, and a job's document list sent in one step; off, their routes answer 404 and the two recurrences are 400.
         */
        const val SERVICE_CATALOGUE = "firm.service_catalogue"

        /**
         * The return's documents (AF58): one document request per firm client's return, synced from filing's required
         * list, the line states and their routes, and the reminders that follow them; off, requests work as before.
         */
        const val RETURN_DOCUMENTS = "portal.return_documents"

        /**
         * The individual client's journey (AF59, AF60): a personal return job's due date and case, the AML hold, the job
         * following filing's approval events, the "return filed" notice and `GET /v1/portal/returns`; off, none of it.
         */
        const val JOURNEY = "portal.journey"

        /** practice-service's AML gate (AX09); read here to make a personal return job of a prospect held (AF59). */
        const val AML_REQUIRED = "firm.aml_required"

        /**
         * AF33: a job of an entity is marked filed only by a member the authorities register lets file for it
         * (practice-service, service call `work-practice-filers`); off, `file` needs `job.file` only, as before.
         */
        const val FILER_CHECK = "firm.filer_check"
    }
}

/**
 * Who may file for an entity at the NRA today (practice-service's authorities register, AF33): the account ids (token
 * `sub`) of the members it lists; empty when practice-service does not hold the entity. Throws
 * [FilersUnavailableException] when practice-service (or identity, for the token) does not answer.
 */
fun interface FilerDirectory {
    fun filers(
        firmId: UUID,
        entityId: UUID,
    ): Set<String>
}

/** The filers could not be read now: 503 `filers_unavailable`, nothing changes and the move can be repeated. */
class FilersUnavailableException(
    val reason: String,
    cause: Throwable? = null,
) : ProblemException(HttpStatus.SERVICE_UNAVAILABLE, "filers_unavailable", "Who may file cannot be checked now") {
    init {
        if (cause != null) initCause(cause)
    }
}

/**
 * Reacts to the work events this service records (automations), in the transaction of the change and with its firm
 * bound. [eventKey] is the subject without `work.` and the version (`job.status_changed`); [facts] are the event's
 * ids and codes as text.
 */
fun interface WorkEventObserver {
    fun observed(
        firmId: UUID,
        eventKey: String,
        facts: Map<String, String>,
    )
}

/**
 * One deadline of a tax-engine rule pack's `deadlines` section: [ruleKey] (`vat-return`), the services it applies to
 * ([serviceKeys], matched against the firm's jobs), its [period] and [due], the last day it can be done: the working day
 * tax-engine moves the [statutoryDue] of the act to when it is a day off (TX02), else that date itself. Dates and
 * fines are the rule pack's (`[verify]` there); this service never computes one. A pack from before TX02 sends none of
 * the fields after [penalty]: such a deadline applies to every entity with a job of its services. [conditions] must hold
 * for the entity, [services] narrows by service (entity kinds, more conditions); [optional] is a possibility, [once] comes
 * once and not every year.
 */
data class RuleDeadline(
    val ruleKey: String,
    val serviceKeys: Set<String>,
    val period: String?,
    val due: LocalDate,
    val penalty: RulePenalty? = null,
    val conditions: List<RuleCondition> = emptyList(),
    val optional: Boolean = false,
    val once: Boolean = false,
    val services: Map<String, ServiceTerms> = emptyMap(),
    val statutoryDue: LocalDate = due,
    /** The rule's name in the rule pack, in the language of the country; null: the pack gives none. */
    val title: String? = null,
)

/** One comparison with a fact of the rule pack (`net_sales gt 130000.00`); only `entity_kind` can be decided here. */
data class RuleCondition(
    val fact: String,
    val op: String,
    val value: String,
)

/** What the rule pack says of a deadline under one catalogue service: the entity kinds of the service and extra conditions. */
data class ServiceTerms(
    val entityKinds: Set<String>,
    val conditions: List<RuleCondition> = emptyList(),
)

/**
 * The deadlines of a tax year's rule pack (tax-engine `GET /v1/{country}/{year}/deadlines`, the rule pack section of AX11).
 * Empty when the rule pack has no `deadlines` section; throws [DeadlinesUnavailableException] when tax-engine cannot
 * answer. [bearerToken] is the caller's token, forwarded.
 */
fun interface DeadlineSource {
    fun deadlines(
        year: Int,
        bearerToken: String?,
    ): List<RuleDeadline>
}

/** tax-engine could not answer: 503 `engine_unavailable`, nothing is made and the call can be repeated. */
class DeadlinesUnavailableException :
    ProblemException(HttpStatus.SERVICE_UNAVAILABLE, "engine_unavailable", "The rule packs cannot be read now")
