package bg.taxfiller.work.service

import bg.taxfiller.catalogue.RegistrationType
import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.RecordRef
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.ProblemException
import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.JobKind
import bg.taxfiller.work.model.RecordView
import bg.taxfiller.work.model.RegistrationKind
import bg.taxfiller.work.model.StoredRecord
import bg.taxfiller.work.model.ValidationFailedException
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ObjectNode
import org.springframework.http.HttpStatus
import java.time.LocalDate
import java.util.UUID

/** 409 `not_entered`: the work after the entry starts with the entry. */
class NotEnteredException : ProblemException(HttpStatus.CONFLICT, "not_entered", "The registration is not entered yet")

/**
 * The work after an entry (TX14): one job per follow-up of the registration's kind that a member chose (all when none is named),
 * due by the follow-up's own term from the day of the entry when a law sets one. One that has its job is not made
 * again; the registration keeps which job is whose (`followUps`). As the caller: the job rules check their right.
 */
class RegistrationFollowUps(
    private val core: RecordCore,
    private val commands: RecordCommandService,
    private val types: RegistrationTypes,
    private val json: ObjectMapper,
) {
    private val store = core.store

    fun make(
        caller: Caller,
        id: UUID,
        keys: List<String>?,
    ): RecordView =
        core.transactions.inFirm(caller.firmId) {
            val record =
                store.reader.findForUpdate(RegistrationKind.table, caller.firmId, id)?.let(store.rows::toModel) ?: throw NotFoundException()
            if (record.status != RegistrationKind.ENTERED) throw NotEnteredException()
            val kind = types.of(record.data) ?: throw NotFoundException()
            val done = record.data.path(RegistrationKind.FOLLOW_UPS).map { it.path(KEY).asText() }
            val chosen = chosen(kind, keys).filter { it !in done }
            val jobs = chosen.associateWith { commands.createIn(JobKind, caller, jobOf(record, kind, it)).id }
            core.views.view(RegistrationKind, caller, if (jobs.isEmpty()) record else keep(caller, record, jobs))
        }

    private fun chosen(
        kind: RegistrationType,
        keys: List<String>?,
    ): List<String> {
        keys.orEmpty().forEachIndexed { i, key -> if (key !in kind.followUps) throw ValidationFailedException("keys[$i]", "not_found") }
        return kind.followUps.filter { keys.isNullOrEmpty() || it in keys }
    }

    private fun jobOf(
        record: StoredRecord,
        kind: RegistrationType,
        key: String,
    ): ObjectNode {
        val data = record.data
        val entity = uuidIn(data, RegistrationKind.ENTITY_ID) ?: throw ValidationFailedException(RegistrationKind.ENTITY_ID, "required")
        val followUp = types.data.followUps.getValue(key)
        val job = json.createObjectNode()
        job.put(RegistrationKind.TITLE, "${followUp.name.bg}: ${data.path(RegistrationKind.TITLE).asText()}".take(MAX_TITLE))
        job.put(RecordRules.CLIENT_ID, clientOf(record).toString()).put(RegistrationKind.ENTITY_ID, entity.toString())
        job.put("serviceKey", followUp.serviceKey ?: kind.serviceKey)
        val entered = LocalDate.parse(data.path(RegistrationKind.ENTERED_ON).asText())
        followUp.term?.let { job.put(RegistrationKind.DUE, it.from(entered).toString()) }
        return job
    }

    private fun keep(
        caller: Caller,
        record: StoredRecord,
        jobs: Map<String, UUID>,
    ): StoredRecord {
        val data = record.data.deepCopy()
        val list = data.withArray(RegistrationKind.FOLLOW_UPS)
        jobs.forEach { (key, job) -> list.addObject().put(KEY, key).put("jobId", job.toString()) }
        val now = core.clock.instant()
        val updated = record.copy(version = record.version + 1, data = data, updatedAt = now)
        store.writer.update(RegistrationKind.table, store.rows.toRow(updated))
        val line = HistoryLine(now, caller.actorId, HistoryKind.EDITED, changes = listOf(RegistrationKind.FOLLOW_UPS))
        store.activity.add(RecordRef(caller.firmId, RegistrationKind.type, record.id), line)
        return updated
    }

    private companion object {
        const val KEY = "key"
        const val MAX_TITLE = 200
    }
}
