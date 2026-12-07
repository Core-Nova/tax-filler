package bg.taxfiller.practice.service

import bg.taxfiller.practice.model.AssignmentKind
import bg.taxfiller.practice.model.BulkOutcome
import bg.taxfiller.practice.model.Caller
import bg.taxfiller.practice.model.ClientGroupKind
import bg.taxfiller.practice.model.PracticePermissions
import bg.taxfiller.practice.model.RecordTables
import bg.taxfiller.practice.model.ValidationFailedException
import bg.taxfiller.records.LockReason
import bg.taxfiller.records.RecordLockedException
import bg.taxfiller.security.authz.Permission
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.ProblemException
import bg.taxfiller.web.authz.PermissionGuard
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ObjectNode
import java.util.UUID

/** Who to put on the client groups of a bulk `assign`. */
data class AssignInput(
    val leadId: UUID,
    val backupId: UUID?,
    val teamIds: List<UUID>,
)

/**
 * `POST /v1/clients/bulk`, action `assign`: each client group gets the lead, backup and team, in a transaction of its
 * own, so one refused or missing client does not undo the others. The restricted flag of an existing assignment stays.
 * Each client is decided on its own (`client.assign`; a hidden one is `not_found`).
 */
class ClientBulkService(
    private val store: RecordStore,
    private val transactions: FirmTransactions,
    private val commands: RecordCommandService,
    private val guard: PermissionGuard,
    private val json: ObjectMapper,
) {
    fun run(
        caller: Caller,
        ids: List<UUID>,
        action: String,
        input: Map<String, Any?>,
    ): List<BulkOutcome> {
        if (action != ASSIGN) throw ValidationFailedException("action", "unknown_action")
        val assign = assignInput(input)
        return ids.map { id ->
            try {
                transactions.inFirm(caller.firmId) { assignOne(caller, id, assign) }
                BulkOutcome(id, null)
            } catch (e: ProblemException) {
                BulkOutcome(id, e.code)
            }
        }
    }

    private fun assignOne(
        caller: Caller,
        clientId: UUID,
        assign: AssignInput,
    ) {
        val client = store.reader.find(RecordTables.CLIENT_GROUP, caller.firmId, clientId) ?: throw NotFoundException()
        guard.require(
            caller.principal,
            Permission.fromKey(PracticePermissions.CLIENT_ASSIGN)!!,
            ClientReferences.resourceOf(caller.firmId, clientId),
        )
        if (client.status == ClientGroupKind.FORMER) throw RecordLockedException(LockReason.CLIENT_FORMER)
        val people = people(assign)
        val existing = store.reader.byClients(RecordTables.ASSIGNMENT, caller.firmId, listOf(clientId)).firstOrNull()
        if (existing == null) {
            commands.createIn(AssignmentKind, caller, people.put(CLIENT_ID, clientId.toString()))
        } else {
            commands.editIn(AssignmentKind, caller, store.rows.toModel(existing), people)
        }
    }

    /** The merge patch of lead, backup and team (null removes the backup). */
    private fun people(assign: AssignInput): ObjectNode {
        val node = json.createObjectNode()
        node.put(LEAD_ID, assign.leadId.toString())
        if (assign.backupId == null) node.putNull(BACKUP_ID) else node.put(BACKUP_ID, assign.backupId.toString())
        node.putArray(TEAM_IDS).apply { assign.teamIds.forEach { add(it.toString()) } }
        return node
    }

    private fun assignInput(input: Map<String, Any?>): AssignInput {
        val lead = uuid(input[LEAD_ID]) ?: throw ValidationFailedException("input.$LEAD_ID", "required")
        val backup = input[BACKUP_ID]?.let { uuid(it) ?: throw ValidationFailedException("input.$BACKUP_ID", "invalid") }
        val team = input[TEAM_IDS] as? List<*> ?: emptyList<Any>()
        val teamIds = team.map { uuid(it) ?: throw ValidationFailedException("input.$TEAM_IDS", "invalid") }
        return AssignInput(lead, backup, teamIds)
    }

    private fun uuid(value: Any?): UUID? = (value as? String)?.let { runCatching { UUID.fromString(it) }.getOrNull() }

    private companion object {
        const val ASSIGN = "assign"
        const val CLIENT_ID = "clientId"
        const val LEAD_ID = "leadId"
        const val BACKUP_ID = "backupId"
        const val TEAM_IDS = "teamIds"
    }
}
