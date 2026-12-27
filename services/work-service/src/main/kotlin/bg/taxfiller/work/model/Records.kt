package bg.taxfiller.work.model

import bg.taxfiller.records.RecordAction
import bg.taxfiller.records.RecordLock
import bg.taxfiller.records.RecordStatus
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.FirmRole
import bg.taxfiller.security.authz.FirmRoleBundles
import bg.taxfiller.security.authz.Permission
import com.fasterxml.jackson.databind.node.ObjectNode
import java.time.Instant
import java.util.UUID

/**
 * Who acts: the verified token in its active firm (`ws`), or the system (events, commands, and a client's answer
 * moving the job). Never the request. [onBehalfOf] names the person the system acts for (a portal contact whose
 * answer moved a job) in history lines and events; the system still holds no permission and is not decided.
 */
data class Caller(
    val principal: Principal?,
    val firmId: UUID,
    val onBehalfOf: String? = null,
) {
    /** The account id (token `sub`), or `system`. */
    val sub: String get() = principal?.subject ?: Actor.SYSTEM_ID

    /** The person to name in history lines (token `act.sub`, else `sub`), or whom the system acts for, or `system`. */
    val actorId: String get() = principal?.auditActor ?: onBehalfOf ?: Actor.SYSTEM_ID

    /** The person to name in events (null when the system acted on its own). */
    val eventActorId: String? get() = principal?.auditActor ?: onBehalfOf

    /**
     * Whether a firm role of the caller holds [permission]: only for the buttons a record offers (`actions`). Every
     * request is still decided by the permission guard. The system holds none (it never sees buttons).
     */
    fun may(permission: String): Boolean {
        val wanted = Permission.fromKey(permission) ?: return false
        return principal
            ?.wsRoles
            .orEmpty()
            .mapNotNull { FirmRole.fromKey(it) }
            .mapNotNull { FirmRoleBundles.BY_ROLE[it] }
            .any { wanted in it.permissions }
    }

    companion object {
        /** The system acting in [firmId] (a signed proposal, a command): history lines name `system`. */
        fun system(firmId: UUID) = Caller(null, firmId)

        /** The system acting in [firmId] for [personId] (a portal contact's answer moving the job). */
        fun systemFor(
            firmId: UUID,
            personId: String,
        ) = Caller(null, firmId, personId)
    }
}

object Actor {
    const val SYSTEM_ID = "system"
}

/** One stored record of any work type: [data] holds the contract's `*Data` fields; [clientId] null for firm-wide work. */
data class StoredRecord(
    val id: UUID,
    val firmId: UUID,
    val clientId: UUID?,
    val version: Int,
    val status: String,
    val data: ObjectNode,
    val createdAt: Instant,
    val updatedAt: Instant,
)

/** A record as a caller sees it: its state, what they may do now and why it no longer changes. */
data class RecordView(
    val type: String,
    val record: StoredRecord,
    val status: RecordStatus,
    val actions: List<RecordAction>,
    val lock: RecordLock?,
)

data class RecordPageView(
    val items: List<RecordView>,
    val nextCursor: String?,
    val counts: Map<String, Int>?,
)

/**
 * What a list filters on besides status and text: the contract's `client`, `entity`, `assignee` (a time entry's or
 * timesheet's `member` too), `job`, `period`, `due`, `week` (ISO week of time), `from` / `to` (ISO dates, inclusive) on
 * the start of meetings and slots, [dueFrom] / [dueTo] on the due date of deadlines and [coveredFor], the member whose
 * job or task the system gave to their cover.
 */
data class RecordFilters(
    val client: UUID? = null,
    val entity: UUID? = null,
    val assignee: String? = null,
    val job: UUID? = null,
    val period: String? = null,
    val due: String? = null,
    val from: String? = null,
    val to: String? = null,
    val week: String? = null,
    val dueFrom: String? = null,
    val dueTo: String? = null,
    val coveredFor: String? = null,
    /** TX14: the kind of a registration. */
    val kind: String? = null,
)

/** The list query of the contract: status, the filters, `q`, `sort` and the page. */
data class RecordQuery(
    val status: String? = null,
    val filters: RecordFilters = RecordFilters(),
    val q: String? = null,
    val sort: String? = null,
    val limit: Int = DEFAULT_LIMIT,
    val cursor: String? = null,
) {
    companion object {
        const val DEFAULT_LIMIT = 50
        const val MAX_LIMIT = 100

        /** `sort` field names every list accepts. */
        val SORT_KEYS = setOf("name", "createdAt", "updatedAt", "status", "due", "start", "date", "risk")
    }
}

/**
 * What a transition's guard sees: who asks, the record and the transition's input. [soleMember] says whether the caller
 * is the firm's only active member; it is asked only when they would approve their own work.
 */
data class TransitionContext(
    val caller: Caller,
    val record: StoredRecord,
    val input: Map<String, Any?>,
    val soleMember: () -> Boolean = { false },
) {
    /** Whether the caller is the author named in [field] (a job's preparer, a letter's owner). */
    fun callerIsAuthor(field: String): Boolean {
        val author = record.data.path(field).asText("")
        return author.isNotEmpty() && author == caller.sub
    }

    /**
     * `reviewer_must_differ` when the caller did the work themselves ([field] names its author), or null. The only
     * active member of a firm has nobody to ask, so they may; the history then says `no_second_reviewer`.
     */
    fun refuseAuthor(field: String): String? = if (callerIsAuthor(field) && !soleMember()) WorkDenyReasons.REVIEWER_MUST_DIFFER else null
}

/** One change of a record, before and after, for the type's rules (references, events). */
data class RecordChange(
    val caller: Caller,
    val before: StoredRecord?,
    val after: StoredRecord?,
)

/** The outcome for one id of a bulk action: [code] is the problem code when it failed. */
data class BulkOutcome(
    val id: UUID,
    val code: String?,
)
