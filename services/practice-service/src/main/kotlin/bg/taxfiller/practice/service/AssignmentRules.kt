package bg.taxfiller.practice.service

import bg.taxfiller.practice.event.AccessFacts
import bg.taxfiller.practice.event.PracticeEventRecorder
import bg.taxfiller.practice.model.AssignmentKind
import bg.taxfiller.practice.model.PracticePermissions
import bg.taxfiller.practice.model.RecordChange
import bg.taxfiller.practice.model.RecordTables
import bg.taxfiller.practice.model.StoredRecord
import bg.taxfiller.practice.repository.RecordReader
import bg.taxfiller.records.AccessProjection
import bg.taxfiller.records.DuplicateRecordException
import com.fasterxml.jackson.databind.node.ObjectNode

/**
 * Assignments: one per client group, written by holders of `client.assign`. Every change updates this service's own
 * `client_access` projection in the same transaction and announces `practice.client.access_changed.v1`, so every
 * firm service refuses an unassigned person on a restricted client at once. A deleted assignment leaves the client
 * unrestricted with nobody assigned.
 */
class AssignmentRules(
    private val clients: ClientReferences,
    private val reader: RecordReader,
    private val projection: AccessProjection,
    private val events: PracticeEventRecorder,
) : NoRules(AssignmentKind.type) {
    override fun prepare(draft: Draft): ObjectNode {
        val clientId = clientIdIn(draft.data)
        clients.requireSameClient(draft.before, clientId)
        val client = clients.requireClient(draft.caller, clientId, PracticePermissions.CLIENT_ASSIGN)
        val taken = reader.byClients(RecordTables.ASSIGNMENT, draft.caller.firmId, listOf(client.id)).any { it.id != draft.id }
        if (taken) throw DuplicateRecordException()
        return draft.data
    }

    override fun saved(change: RecordChange) {
        val record = change.after ?: change.before ?: return
        val restricted =
            change.after
                ?.data
                ?.path(RESTRICTED)
                ?.asBoolean(false) ?: false
        val members = change.after?.let(::members).orEmpty()
        projection.clientAccessChanged(record.firmId, record.clientId, restricted, members.toSet())
        val lead =
            change.after
                ?.data
                ?.path(LEAD_ID)
                ?.asText("")
                ?.takeIf { it.isNotBlank() }
        events.clientAccessChanged(record.firmId, change.caller.actorId, record.clientId, AccessFacts(restricted, members, lead))
    }

    /** Lead, backup and team: the account ids with access, sorted and without repeats. */
    private fun members(record: StoredRecord): List<String> {
        val data = record.data
        val team = data.path(TEAM_IDS).map { it.asText() }
        return (listOf(data.path(LEAD_ID).asText(""), data.path(BACKUP_ID).asText("")) + team)
            .filter { it.isNotBlank() }
            .distinct()
            .sorted()
    }

    private companion object {
        const val RESTRICTED = "restricted"
        const val LEAD_ID = "leadId"
        const val BACKUP_ID = "backupId"
        const val TEAM_IDS = "teamIds"
    }
}
