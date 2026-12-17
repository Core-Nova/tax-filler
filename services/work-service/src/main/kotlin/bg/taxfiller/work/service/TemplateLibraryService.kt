package bg.taxfiller.work.service

import bg.taxfiller.records.IfMatch
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.ProblemException
import bg.taxfiller.work.entity.TemplateRow
import bg.taxfiller.work.entity.TemplateVersionRow
import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.RenderedTemplate
import bg.taxfiller.work.model.StoredTemplate
import bg.taxfiller.work.model.TemplateContent
import bg.taxfiller.work.model.TemplateContext
import bg.taxfiller.work.model.TemplateDetail
import bg.taxfiller.work.model.TemplateFilter
import bg.taxfiller.work.model.TemplateStatus
import bg.taxfiller.work.model.TemplateVersion
import bg.taxfiller.work.model.ValidationFailedException
import bg.taxfiller.work.repository.TemplateStore
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.http.HttpStatus
import java.time.Clock
import java.util.UUID

/**
 * The firm's templates library (AF38): task lists, checklists, messages and document-request lists the firm writes
 * once. An edit never changes a version, it adds one (`If-Match` on the current version), so a job made from version 2
 * keeps pointing at version 2 ([TemplateApplyService] records the use). An archived template is kept but not offered or
 * applied, and not edited until restored. Names are unique among a firm's active templates of a kind (409 `duplicate`).
 * Reading is for every member, changing is the route's `firm.manage`.
 */
class TemplateLibraryService(
    private val transactions: FirmTransactions,
    private val templates: TemplateStore,
    private val renderer: TemplateRenderer,
    private val json: ObjectMapper,
    private val clock: Clock,
) {
    fun list(
        caller: Caller,
        filter: TemplateFilter,
    ): List<StoredTemplate> =
        transactions.inFirm(caller.firmId) {
            templates.list(caller.firmId, filter).map { head -> model(head, templates.version(caller.firmId, head.id, head.version)!!) }
        }

    fun get(
        caller: Caller,
        id: UUID,
    ): TemplateDetail =
        transactions.inFirm(caller.firmId) {
            val head = head(caller, id)
            val versions = templates.versions(caller.firmId, id).map(::versionModel)
            TemplateDetail(model(head, templates.version(caller.firmId, id, head.version)!!), versions)
        }

    fun version(
        caller: Caller,
        id: UUID,
        version: Int,
    ): TemplateVersion =
        transactions.inFirm(caller.firmId) {
            versionModel(templates.version(caller.firmId, id, version) ?: throw NotFoundException())
        }

    fun create(
        caller: Caller,
        kind: String,
        name: String?,
        content: TemplateContent,
    ): StoredTemplate =
        transactions.inFirm(caller.firmId) {
            val saved = checked(kind, name, content)
            return@inFirm insert(caller, kind, saved.first, saved.second)
        }

    /** Adds a version with the new name and content; the same content under the same name changes nothing. */
    fun update(
        caller: Caller,
        id: UUID,
        ifMatch: String?,
        name: String?,
        content: TemplateContent,
    ): StoredTemplate =
        transactions.inFirm(caller.firmId) {
            val head = templates.find(caller.firmId, id, forUpdate = true) ?: throw NotFoundException()
            IfMatch.require(ifMatch, head.version)
            if (head.status == TemplateStatus.ARCHIVED) throw ProblemException(HttpStatus.CONFLICT, "archived", "Template is archived")
            val (newName, newContent) = checked(head.kind, name, content)
            val current = templates.version(caller.firmId, id, head.version)!!
            if (newName == head.name && newContent == read(current.content)) return@inFirm model(head, current)
            if (templates.nameTaken(caller.firmId, head.kind, newName, id)) throw ValidationFailedException("name", "duplicate")
            val now = clock.instant()
            val next = head.copy(name = newName, version = head.version + 1, updatedAt = now)
            templates.saveHead(next)
            val row = versionRow(next, newContent, caller, now)
            templates.addVersion(row)
            model(next, row)
        }

    fun archive(
        caller: Caller,
        id: UUID,
    ): StoredTemplate = setStatus(caller, id, TemplateStatus.ARCHIVED)

    fun restore(
        caller: Caller,
        id: UUID,
    ): StoredTemplate = setStatus(caller, id, TemplateStatus.ACTIVE)

    /** Fills a draft the editor is working on (nothing is stored): the live preview and the unknown fields it names. */
    fun preview(
        caller: Caller,
        kind: String,
        content: TemplateContent,
        context: TemplateContext,
    ): RenderedTemplate {
        val values = renderer.values(null, context, clock.instant().atZone(ZONE).toLocalDate())
        return renderer.render(kind, TemplateRules.normalise(kind, content), values)
    }

    /** Adds the standard templates the firm does not have yet (by kind and name); returns the ones made. */
    fun seed(caller: Caller): List<StoredTemplate> =
        transactions.inFirm(caller.firmId) {
            TemplateSeeds.ALL
                .filterNot { templates.nameTaken(caller.firmId, it.kind, it.name, null) }
                .map { insert(caller, it.kind, it.name, TemplateRules.normalise(it.kind, it.content)) }
        }

    private fun setStatus(
        caller: Caller,
        id: UUID,
        status: String,
    ): StoredTemplate =
        transactions.inFirm(caller.firmId) {
            val head = templates.find(caller.firmId, id, forUpdate = true) ?: throw NotFoundException()
            val current = templates.version(caller.firmId, id, head.version)!!
            if (head.status == status) return@inFirm model(head, current)
            if (status == TemplateStatus.ACTIVE && templates.nameTaken(caller.firmId, head.kind, head.name, id)) {
                throw ProblemException(HttpStatus.CONFLICT, "duplicate", "An active template has this name")
            }
            val next = head.copy(status = status, updatedAt = clock.instant())
            templates.saveHead(next)
            model(next, current)
        }

    private fun insert(
        caller: Caller,
        kind: String,
        name: String,
        content: TemplateContent,
    ): StoredTemplate {
        if (templates.nameTaken(caller.firmId, kind, name, null)) throw ValidationFailedException("name", "duplicate")
        val now = clock.instant()
        val head = TemplateRow(UUID.randomUUID(), caller.firmId, kind, name, TemplateStatus.ACTIVE, 1, now, now, caller.sub)
        templates.saveHead(head)
        val row = versionRow(head, content, caller, now)
        templates.addVersion(row)
        return model(head, row)
    }

    /** The name and content as they are stored, or 400 `validation_failed` naming the fields (never their values). */
    private fun checked(
        kind: String,
        name: String?,
        content: TemplateContent,
    ): Pair<String, TemplateContent> {
        val problems = TemplateRules.problems(kind, name, content)
        if (problems.isNotEmpty()) throw ValidationFailedException(problems)
        return name!!.trim() to TemplateRules.normalise(kind, content)
    }

    private fun head(
        caller: Caller,
        id: UUID,
    ): TemplateRow = templates.find(caller.firmId, id) ?: throw NotFoundException()

    private fun versionRow(
        head: TemplateRow,
        content: TemplateContent,
        caller: Caller,
        now: java.time.Instant,
    ) = TemplateVersionRow(head.id, head.firmId, head.version, head.name, json.writeValueAsString(content), now, caller.sub)

    private fun read(text: String): TemplateContent = json.readValue(text, TemplateContent::class.java)

    private fun versionModel(row: TemplateVersionRow) =
        TemplateVersion(row.templateId, row.version, row.name, read(row.content), row.createdAt, row.createdBy)

    private fun model(
        head: TemplateRow,
        version: TemplateVersionRow,
    ) = StoredTemplate(
        head.id,
        head.firmId,
        head.kind,
        head.name,
        head.status,
        head.version,
        read(version.content),
        head.createdAt,
        head.updatedAt,
        head.createdBy,
    )

    private companion object {
        val ZONE: java.time.ZoneId = java.time.ZoneId.of("Europe/Sofia")
    }
}
