package bg.taxfiller.practice.service

import bg.taxfiller.practice.event.AccessFacts
import bg.taxfiller.practice.event.PracticeEventRecorder
import bg.taxfiller.practice.model.AssignmentKind
import bg.taxfiller.practice.model.PracticePermissions
import bg.taxfiller.practice.model.RecordChange
import bg.taxfiller.practice.model.RecordTables
import bg.taxfiller.practice.model.StoredRecord
import bg.taxfiller.practice.model.ValidationFailedException
import bg.taxfiller.practice.repository.RecordReader
import bg.taxfiller.records.AccessProjection
import bg.taxfiller.records.DuplicateRecordException
import com.fasterxml.jackson.databind.node.ObjectNode
import java.util.UUID

/**
 * Assignments: one per client group, written by holders of `client.assign`. Every change updates this service's own
 * `client_access` projection in the same transaction and announces `practice.client.access_changed.v1`, so every
 * firm service refuses an unassigned person on a restricted client at once. A deleted assignment leaves the client
 * unrestricted with nobody assigned (AF04).
 *
 * Lead, backup and team are people of the firm, never of another: each id a change adds must be an active member here
 * (identity's member events, `member_status`; 400 `not_member`), and the backup is not the lead (400 `same_as_lead`).
 * Ids already on the assignment are not checked again, so a member who left does not block an edit that removes them.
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
        requireMembers(draft)
        return draft.data
    }

    private fun requireMembers(draft: Draft) {
        val data = draft.data
        val lead = data.path(LEAD_ID).asText("")
        val backup = data.path(BACKUP_ID).asText("")
        if (backup.isNotBlank() && backup == lead) throw ValidationFailedException(BACKUP_ID, "same_as_lead")
        val known =
            draft.before
                ?.let(::members)
                .orEmpty()
                .toSet()
        val firm = draft.caller.firmId
        requireActive(firm, LEAD_ID, listOf(lead), known)
        requireActive(firm, BACKUP_ID, listOf(backup), known)
        requireActive(firm, TEAM_IDS, data.path(TEAM_IDS).map { it.asText() }, known)
    }

    /** 400 `not_member` on [field] when one of [ids] that is not [known] already is no active member of the firm. */
    private fun requireActive(
        firmId: UUID,
        field: String,
        ids: List<String>,
        known: Set<String>,
    ) {
        val added = ids.filter { it.isNotBlank() && it !in known }
        if (added.any { !projection.isActiveMember(firmId, it) }) throw ValidationFailedException(field, NOT_MEMBER)
    }

    override fun saved(change: RecordChange) {
        val record = change.after ?: change.before ?: return
        val restricted =
            change.after
                ?.data
                ?.path(RESTRICTED)
                ?.asBoolean(false) ?: false
        val members = change.after?.let(::members).orEmpty()
        projection.clientAccessChanged(record.firmId, record.clientId, restricted, members.toSet(), at = null)
        val facts = AccessFacts(restricted, members, idIn(change.after, LEAD_ID), idIn(change.after, BACKUP_ID))
        events.clientAccessChanged(record.firmId, change.caller.actorId, record.clientId, facts)
    }

    private fun idIn(
        record: StoredRecord?,
        field: String,
    ): String? =
        record
            ?.data
            ?.path(field)
            ?.asText("")
            ?.takeIf { it.isNotBlank() && it != "null" }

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
        const val NOT_MEMBER = "not_member"
    }
}
