package bg.taxfiller.practice.model

import bg.taxfiller.records.LockReason
import bg.taxfiller.records.RecordLock
import bg.taxfiller.records.StateMachine
import bg.taxfiller.records.Tone
import bg.taxfiller.records.Transition

/**
 * One practice record type: where it is stored, its state machine, who may change it. A new type is a new
 * implementation registered in the list of kinds (config), never a new branch in the services.
 */
interface RecordKind {
    /** The record `type` on the wire and in history lines (`client`, `entity`, ...). */
    val type: String

    /** Its table (one of [RecordTables.ALL]). */
    val table: String

    val machine: StateMachine<TransitionContext>
    val initialStatus: String

    /** Catalogue key needed to create, edit and delete it. */
    val writePermission: String

    /** False when the contract has no delete for the type (a client group is offboarded, never deleted). */
    val deletable: Boolean get() = true

    /** Fields the server fills; ignored when a client sends them. */
    val readOnlyFields: Set<String> get() = emptySet()

    /** Why the record itself no longer changes (its own status), or null. */
    fun ownLock(record: StoredRecord): RecordLock? = null
}

/** The tables of the record types; repositories accept no other names. */
object RecordTables {
    const val CLIENT_GROUP = "client_group"
    const val ENTITY = "entity"
    const val CONTACT = "contact"
    const val FACT = "fact"
    const val ASSIGNMENT = "assignment"
    val ALL = setOf(CLIENT_GROUP, ENTITY, CONTACT, FACT, ASSIGNMENT)
}

/** Catalogue keys used here (contracts/permissions/catalogue.yaml). */
object PracticePermissions {
    const val CLIENT_READ = "client.read"
    const val CLIENT_WRITE = "client.write"
    const val CLIENT_ASSIGN = "client.assign"
    const val CLIENT_OFFBOARD = "client.offboard"
    const val CLIENT_RESTRICTED_READ = "client.restricted.read"
}

/**
 * Client group (demo `LIFE.grp`): prospect, client, leaving (handover), former. `prospect` becomes `client` when the
 * proposal is signed and the AML file approved (events, later slices), not by hand. Offboarding asks for the
 * handover date; a former client is locked (`client_former`) until it is taken back.
 */
object ClientGroupKind : RecordKind {
    const val PROSPECT = "prospect"
    const val CLIENT = "client"
    const val LEAVING = "leaving"
    const val FORMER = "former"
    const val HANDOVER_DATE = "handoverDate"

    override val type = "client"
    override val table = RecordTables.CLIENT_GROUP
    override val initialStatus = PROSPECT
    override val writePermission = PracticePermissions.CLIENT_WRITE
    override val deletable = false
    override val readOnlyFields = setOf("leadId", "restricted", HANDOVER_DATE)

    override val machine =
        StateMachine<TransitionContext>(
            type,
            mapOf(PROSPECT to Tone.INFO, CLIENT to Tone.SUCCESS, LEAVING to Tone.WARNING, FORMER to Tone.NEUTRAL),
            listOf(
                Transition("offboard", setOf(CLIENT), LEAVING, PracticePermissions.CLIENT_OFFBOARD, listOf(HANDOVER_DATE)),
                Transition("handover", setOf(LEAVING), FORMER, PracticePermissions.CLIENT_OFFBOARD),
                Transition("takeback", setOf(FORMER), CLIENT, PracticePermissions.CLIENT_OFFBOARD),
            ),
        )

    override fun ownLock(record: StoredRecord): RecordLock? =
        if (record.status == FORMER) RecordLock(LockReason.CLIENT_FORMER, record.updatedAt) else null
}

/** Company or person in a client group (demo `LIFE.ent`): active, dormant (no activity), closed. */
object EntityKind : RecordKind {
    override val type = "entity"
    override val table = RecordTables.ENTITY
    override val initialStatus = "active"
    override val writePermission = PracticePermissions.CLIENT_WRITE

    override val machine =
        StateMachine<TransitionContext>(
            type,
            mapOf("active" to Tone.SUCCESS, "dormant" to Tone.INFO, "closed" to Tone.NEUTRAL),
            listOf(
                Transition("dormant", setOf("active"), "dormant", PracticePermissions.CLIENT_WRITE),
                Transition("close", setOf("active", "dormant"), "closed", PracticePermissions.CLIENT_WRITE),
                Transition("reactivate", setOf("dormant"), "active", PracticePermissions.CLIENT_WRITE),
                Transition("reopen", setOf("closed"), "active", PracticePermissions.CLIENT_WRITE),
            ),
        )
}

/** A person the firm talks to, with roles per entity: active or inactive (left the company). */
object ContactKind : RecordKind {
    override val type = "contact"
    override val table = RecordTables.CONTACT
    override val initialStatus = "active"
    override val writePermission = PracticePermissions.CLIENT_WRITE

    override val machine =
        StateMachine<TransitionContext>(
            type,
            mapOf("active" to Tone.SUCCESS, "inactive" to Tone.NEUTRAL),
            listOf(
                Transition("deactivate", setOf("active"), "inactive", PracticePermissions.CLIENT_WRITE),
                Transition("activate", setOf("inactive"), "active", PracticePermissions.CLIENT_WRITE),
            ),
        )
}

/** A fact pinned on a client page: always `pinned`; unpinning deletes it. */
object FactKind : RecordKind {
    override val type = "fact"
    override val table = RecordTables.FACT
    override val initialStatus = "pinned"
    override val writePermission = PracticePermissions.CLIENT_WRITE
    override val readOnlyFields = setOf("pinnedBy")

    override val machine = StateMachine<TransitionContext>(type, mapOf("pinned" to Tone.INFO), emptyList())
}

/** Who works on a client group and whether it is restricted: one per client group, always `active`. */
object AssignmentKind : RecordKind {
    override val type = "assignment"
    override val table = RecordTables.ASSIGNMENT
    override val initialStatus = "active"
    override val writePermission = PracticePermissions.CLIENT_ASSIGN

    override val machine = StateMachine<TransitionContext>(type, mapOf("active" to Tone.SUCCESS), emptyList())
}

/** Every record type of the service, by type key (the `resource` of `@Requires`). */
class RecordKinds(
    kinds: List<RecordKind>,
) {
    private val byType = kinds.associateBy { it.type }

    fun of(type: String): RecordKind? = byType[type]

    companion object {
        val ALL = RecordKinds(listOf(ClientGroupKind, EntityKind, ContactKind, FactKind, AssignmentKind))
    }
}
