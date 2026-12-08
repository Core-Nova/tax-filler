package bg.taxfiller.practice.model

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

/** Who acts: the verified token in its active firm (`ws`). The firm never comes from the request. */
data class Caller(
    val principal: Principal,
    val firmId: UUID,
) {
    val sub: String get() = principal.subject

    /** The person to name in history lines and events (token `act.sub`, else `sub`). */
    val actorId: String get() = principal.auditActor

    val actor: Actor get() = Actor(actorId, actorId)

    /**
     * Whether a firm role of the caller holds [permission]: only for the buttons a record offers (`actions`). Every
     * request is still decided by the permission guard.
     */
    fun may(permission: String): Boolean {
        val wanted = Permission.fromKey(permission) ?: return false
        return principal.wsRoles
            .mapNotNull { FirmRole.fromKey(it) }
            .mapNotNull { FirmRoleBundles.BY_ROLE[it] }
            .any { wanted in it.permissions }
    }
}

/**
 * Who a change is written down for: [historyId] in history lines (a member, a contact or `system`), [eventId] in events
 * (a member's account id, or null when the provider's callback or the system acted).
 */
data class Actor(
    val historyId: String,
    val eventId: String?,
) {
    companion object {
        const val SYSTEM_ID = "system"
        val SYSTEM = Actor(SYSTEM_ID, null)
    }
}

/** One stored record of any practice type: [data] holds the contract's `*Data` fields. */
data class StoredRecord(
    val id: UUID,
    val firmId: UUID,
    val clientId: UUID,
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
 * The list filters of the contract (`status`, `client`, `entity`, `assignee`, `q`, `sort`) and the page; the
 * registers add [holder] (a KEP's holder) and [expiringWithin] (expiry today plus that many days or earlier).
 */
data class RecordQuery(
    val status: String? = null,
    val client: UUID? = null,
    val entity: UUID? = null,
    val assignee: String? = null,
    val q: String? = null,
    val sort: String? = null,
    val limit: Int = DEFAULT_LIMIT,
    val cursor: String? = null,
    val holder: String? = null,
    val expiringWithin: Int? = null,
) {
    companion object {
        const val DEFAULT_LIMIT = 50
        const val MAX_LIMIT = 100

        /** The longest `expiringWithin` a list accepts, in days. */
        const val MAX_EXPIRING_WITHIN = 3650

        /** `sort` field names every list accepts. */
        val SORT_KEYS = setOf("name", "createdAt", "updatedAt", "status")
    }
}

/** What a transition's guard sees: who asks, the record and the transition's input. */
data class TransitionContext(
    val caller: Caller,
    val record: StoredRecord,
    val input: Map<String, Any?>,
)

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
