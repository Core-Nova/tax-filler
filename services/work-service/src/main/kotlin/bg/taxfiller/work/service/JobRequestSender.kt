package bg.taxfiller.work.service

import bg.taxfiller.records.AbsenceCover
import bg.taxfiller.records.RecordLockedException
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.ProblemException
import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.JobKind
import bg.taxfiller.work.model.JobTemplateKind
import bg.taxfiller.work.model.JobTemplatePlan
import bg.taxfiller.work.model.RecordTables
import bg.taxfiller.work.model.RecordView
import bg.taxfiller.work.model.RequestKind
import bg.taxfiller.work.model.StoredRecord
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ObjectNode
import org.springframework.http.HttpStatus
import java.time.LocalDate
import java.util.UUID

/** 409 `no_request_list`: the job has no template with documents to ask for (or the template is gone). */
class NoRequestListException : ProblemException(HttpStatus.CONFLICT, "no_request_list", "The job's template has no document list")

/** 409 `already_requested`: the job's documents are asked for already (a cancelled request does not count). */
class AlreadyRequestedException : ProblemException(HttpStatus.CONFLICT, "already_requested", "The job's documents were asked for already")

/**
 * Sends the document list of a job's template to the client in one step (TX04, flag `firm.service_catalogue`): one
 * request on the portal for the job, its client group and entity, a line per document with its `docType`. Wanted by the
 * day named, else the template's `requestDaysBefore` before the job's due date (the due date itself when that day has
 * passed). Once per job: a request of the job's template or of its return (AF58) that is not cancelled is 409. The caller's
 * `job.write` on the job was decided before the handler; the lines' document types are server fields, so the system
 * writes them for the caller, whom the history and the event name. Only a member's command sends it, never a sweep.
 */
class JobRequestSender(
    private val core: RecordCore,
    private val commands: RecordCommandService,
    private val json: ObjectMapper,
) {
    private val store = core.store

    fun send(
        caller: Caller,
        jobId: UUID,
        due: LocalDate?,
    ): RecordView =
        core.transactions.inFirm(caller.firmId) {
            val job = store.reader.find(JobKind.table, caller.firmId, jobId)?.let(store.rows::toModel) ?: throw NotFoundException()
            core.views.view(RequestKind, caller, sendIn(caller, job, due))
        }

    /** As [send], inside the caller's firm transaction (a job just started). */
    fun sendIn(
        caller: Caller,
        job: StoredRecord,
        due: LocalDate?,
    ): StoredRecord {
        JobKind.ownLock(job)?.let { throw RecordLockedException(it.reason) }
        val plan = planOf(caller, job)
        val asked = store.reader.withField(RecordTables.REQUEST, caller.firmId, JOB_ID, job.id.toString()).map(store.rows::toModel)
        if (asked.any { it.status != RequestKind.CANCELLED && ownList(it) }) throw AlreadyRequestedException()
        val server = json.createObjectNode().put(RequestKind.TEMPLATE_ID, plan.id.toString())
        return commands.createIn(RequestKind, Caller.systemFor(caller.firmId, caller.actorId), data(job, plan, due), server)
    }

    /** The list of a template or of a return; a request a member wrote by hand does not stand in the way. */
    private fun ownList(request: StoredRecord): Boolean =
        request.data.hasNonNull(RequestKind.TEMPLATE_ID) || request.data.path(RequestKind.KIND).asText() == RequestKind.KIND_RETURN

    private fun planOf(
        caller: Caller,
        job: StoredRecord,
    ): JobTemplatePlan {
        val templateId = uuidIn(job.data, JobKind.TEMPLATE_ID) ?: throw NoRequestListException()
        val template = store.reader.find(JobTemplateKind.table, caller.firmId, templateId) ?: throw NoRequestListException()
        return JobTemplatePlan.of(store.rows.toModel(template)).also { if (it.requestItems.isEmpty()) throw NoRequestListException() }
    }

    private fun data(
        job: StoredRecord,
        plan: JobTemplatePlan,
        due: LocalDate?,
    ): ObjectNode {
        val data = json.createObjectNode()
        data.put(TITLE, job.data.path(TITLE).asText())
        data.put(RecordRules.CLIENT_ID, job.clientId.toString()).put(JOB_ID, job.id.toString())
        data.putArray("entityIds").add(job.data.path("entityId").asText())
        data.putArray(RequestRules.CHANNELS).add("portal")
        (due ?: wantedBy(job, plan))?.let { data.put(DUE, it.toString()) }
        val items = data.putArray(RequestKind.ITEMS)
        plan.requestItems.forEach { items.add(it.deepCopy()) }
        return data
    }

    private fun wantedBy(
        job: StoredRecord,
        plan: JobTemplatePlan,
    ): LocalDate? {
        val jobDue =
            job.data
                .path(DUE)
                .takeIf { it.isTextual }
                ?.let { LocalDate.parse(it.asText()) } ?: return null
        val today = LocalDate.ofInstant(core.clock.instant(), AbsenceCover.FIRM_ZONE)
        return listOf(jobDue.minusDays((plan.requestDays ?: 0).toLong()), jobDue).firstOrNull { !it.isBefore(today) }
    }

    private companion object {
        const val JOB_ID = "jobId"
        const val TITLE = "title"
        const val DUE = "due"
    }
}
