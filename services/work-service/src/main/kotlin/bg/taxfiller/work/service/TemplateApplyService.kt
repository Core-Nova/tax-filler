package bg.taxfiller.work.service

import bg.taxfiller.records.RecordLockedException
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.ProblemException
import bg.taxfiller.work.entity.TemplateUseRow
import bg.taxfiller.work.model.AppliedTemplate
import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.JobKind
import bg.taxfiller.work.model.RenderedTemplate
import bg.taxfiller.work.model.RequestKind
import bg.taxfiller.work.model.StoredRecord
import bg.taxfiller.work.model.TaskKind
import bg.taxfiller.work.model.TemplateContent
import bg.taxfiller.work.model.TemplateContext
import bg.taxfiller.work.model.TemplateKinds
import bg.taxfiller.work.model.TemplateStatus
import bg.taxfiller.work.model.TemplateUse
import bg.taxfiller.work.model.TemplateVersion
import bg.taxfiller.work.model.ValidationFailedException
import bg.taxfiller.work.repository.TemplateStore
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ObjectNode
import org.springframework.http.HttpStatus
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID

/** The ports [TemplateApplyService] uses besides the record commands: the library's storage, the renderer and JSON. */
data class TemplateApplyPorts(
    val templates: TemplateStore,
    val renderer: TemplateRenderer,
    val json: ObjectMapper,
)

/**
 * Uses a template on a job (AF38). The library owns the text; the records are made here, in the caller's name and the
 * caller's firm transaction, so everything lands or nothing does:
 * - a task list makes one task per item (`source` `template`, `templateKey` `<template id>@<version>`), its due date
 *   counted from the job's due date, else from today;
 * - a checklist adds its steps to the job's checklist (steps it already has are skipped);
 * - a request list makes a document request of the job's client with the template's items;
 * - a message is only rendered ([render]): the preview comes from here, the mail is made in conversation-service.
 * An archived template is not applied (409 `archived`). A filed job takes nothing (409 `record_locked`). Every apply
 * writes a `template_use` row, so the job keeps the version it was made from even when the template changes later.
 */
class TemplateApplyService(
    core: RecordCore,
    private val commands: RecordCommandService,
    private val checklists: ChecklistService,
    ports: TemplateApplyPorts,
) {
    private val templates = ports.templates
    private val renderer = ports.renderer
    private val json = ports.json
    private val store = core.store
    private val transactions = core.transactions
    private val clock = core.clock

    /** The template (a version, else the current one) with its fields filled from the job (when named) and [context]. */
    fun render(
        caller: Caller,
        templateId: UUID,
        version: Int?,
        jobId: UUID?,
        context: TemplateContext,
    ): RenderedTemplate =
        transactions.inFirm(caller.firmId) {
            val job = jobId?.let { job(caller, it) }
            val (kind, content, _) = pick(caller, templateId, version)
            renderer.render(kind, content, renderer.values(job?.let(::facts), context, today()))
        }

    fun apply(
        caller: Caller,
        jobId: UUID,
        templateId: UUID,
        version: Int?,
        context: TemplateContext,
    ): AppliedTemplate =
        transactions.inFirm(caller.firmId) {
            val job = job(caller, jobId)
            JobKind.ownLock(job)?.let { throw RecordLockedException(it.reason) }
            val (kind, content, used) = pick(caller, templateId, version, forApply = true)
            val rendered = renderer.render(kind, content, renderer.values(facts(job), context, today()))
            val key = "$templateId@${used.version}"
            val result =
                when (kind) {
                    TemplateKinds.TASK_LIST -> tasks(caller, job, content, rendered, key)
                    TemplateKinds.CHECKLIST ->
                        AppliedTemplate(
                            templateId,
                            used.version,
                            kind,
                            stepsAdded = checklists.append(caller, jobId, rendered.items),
                        )
                    TemplateKinds.REQUEST_LIST -> request(caller, job, content, rendered)
                    else -> throw ValidationFailedException("templateId", "not_applicable")
                }
            val target = if (kind == TemplateKinds.REQUEST_LIST) REQUEST else JOB
            templates.addUse(
                TemplateUseRow(
                    UUID.randomUUID(),
                    caller.firmId,
                    templateId,
                    used.version,
                    kind,
                    target,
                    result.requestId ?: jobId,
                    caller.sub,
                    clock.instant(),
                ),
            )
            result.copy(templateId = templateId, version = used.version, kind = kind, missing = rendered.missing)
        }

    /** The templates a job or request was made from, with the version each used (oldest first). */
    fun uses(
        caller: Caller,
        targetId: UUID,
    ): List<TemplateUse> =
        transactions.inFirm(caller.firmId) {
            templates.uses(caller.firmId, targetId).map {
                TemplateUse(it.id, it.templateId, it.version, it.kind, it.targetType, it.targetId, it.usedBy, it.usedAt)
            }
        }

    private fun tasks(
        caller: Caller,
        job: StoredRecord,
        content: TemplateContent,
        rendered: RenderedTemplate,
        key: String,
    ): AppliedTemplate {
        val base =
            job.data
                .path(DUE)
                .asText(null)
                ?.let(LocalDate::parse) ?: today()
        val ids =
            content.items.orEmpty().mapIndexed { i, item ->
                val data = json.createObjectNode()
                data.put(TITLE, rendered.items[i].take(MAX_TITLE))
                data.put(JOB_ID, job.id.toString())
                data.put(SOURCE, TEMPLATE_SOURCE)
                data.put(TEMPLATE_KEY, key)
                item.dueInDays?.let { data.put(DUE, base.plusDays(it.toLong()).toString()) }
                item.priority?.let { data.put(PRIORITY, it) }
                commands.createIn(TaskKind, caller, data).id
            }
        return AppliedTemplate(UUID(0, 0), 0, TemplateKinds.TASK_LIST, taskIds = ids)
    }

    private fun request(
        caller: Caller,
        job: StoredRecord,
        content: TemplateContent,
        rendered: RenderedTemplate,
    ): AppliedTemplate {
        val data = json.createObjectNode()
        data.put(TITLE, (rendered.title ?: job.data.path(TITLE).asText()).take(MAX_TITLE))
        data.put(CLIENT_ID, job.clientId.toString())
        data.put(JOB_ID, job.id.toString())
        job.data
            .path(ENTITY_ID)
            .asText(null)
            ?.let { data.putArray(ENTITY_IDS).add(it) }
        content.dueInDays?.let { data.put(DUE, today().plusDays(it.toLong()).toString()) }
        data.putArray(CHANNELS).add(PORTAL)
        val items = data.putArray(ITEMS)
        rendered.items.forEach { items.addObject().put(TITLE, it.take(MAX_TITLE)) }
        val request = commands.createIn(RequestKind, caller, data)
        return AppliedTemplate(UUID(0, 0), 0, TemplateKinds.REQUEST_LIST, requestId = request.id)
    }

    /** The kind, content and version of the template to use; an archived one only for reading. */
    private fun pick(
        caller: Caller,
        id: UUID,
        version: Int?,
        forApply: Boolean = false,
    ): Triple<String, TemplateContent, TemplateVersion> {
        val head = templates.find(caller.firmId, id) ?: throw NotFoundException()
        if (forApply &&
            head.status == TemplateStatus.ARCHIVED
        ) {
            throw ProblemException(HttpStatus.CONFLICT, "archived", "Template is archived")
        }
        val row = templates.version(caller.firmId, id, version ?: head.version) ?: throw NotFoundException()
        val content = json.readValue(row.content, TemplateContent::class.java)
        return Triple(head.kind, content, TemplateVersion(id, row.version, row.name, content, row.createdAt, row.createdBy))
    }

    private fun job(
        caller: Caller,
        jobId: UUID,
    ): StoredRecord = store.reader.find(JobKind.table, caller.firmId, jobId)?.let(store.rows::toModel) ?: throw NotFoundException()

    private fun facts(job: StoredRecord): JobFacts {
        val data: ObjectNode = job.data
        return JobFacts(
            data.path(TITLE).asText(null),
            data.path(PERIOD).asText(null),
            data.path(SERVICE_KEY).asText(null),
            data.path(DUE).asText(null)?.let(LocalDate::parse),
        )
    }

    private fun today(): LocalDate = clock.instant().atZone(ZONE).toLocalDate()

    private companion object {
        val ZONE: ZoneId = ZoneId.of("Europe/Sofia")
        const val TITLE = "title"
        const val PERIOD = "period"
        const val SERVICE_KEY = "serviceKey"
        const val DUE = "due"
        const val JOB_ID = "jobId"
        const val CLIENT_ID = "clientId"
        const val ENTITY_ID = "entityId"
        const val ENTITY_IDS = "entityIds"
        const val CHANNELS = "channels"
        const val ITEMS = "items"
        const val PORTAL = "portal"
        const val SOURCE = "source"
        const val TEMPLATE_SOURCE = "template"
        const val TEMPLATE_KEY = "templateKey"
        const val PRIORITY = "priority"
        const val MAX_TITLE = 200
        const val JOB = "job"
        const val REQUEST = "request"
    }
}
