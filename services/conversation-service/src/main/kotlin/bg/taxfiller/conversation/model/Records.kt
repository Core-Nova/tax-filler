package bg.taxfiller.conversation.model

import bg.taxfiller.records.PortalRights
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

/** Who acts: the verified token in its active firm (`ws`), or the system (events and commands). Never the request. */
data class Caller(
    val principal: Principal?,
    val firmId: UUID,
) {
    /** The account id (token `sub`), or `system`. */
    val sub: String get() = principal?.subject ?: Actor.SYSTEM_ID

    /** The person to name in history lines (token `act.sub`, else `sub`), or `system`. */
    val actorId: String get() = principal?.auditActor ?: Actor.SYSTEM_ID

    /** The person to name in events (null when the system acted). */
    val eventActorId: String? get() = principal?.auditActor

    /** A client's portal contact (`contact` in `ws_roles`) rather than a firm member: decided on `portal.*` permissions. */
    val isContact: Boolean get() = principal?.wsRoles.orEmpty().contains(PortalRights.CONTACT_ROLE)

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
        /** The system acting in [firmId] (inbound mail, the snooze sweep): history lines name `system`. */
        fun system(firmId: UUID) = Caller(null, firmId)
    }
}

object Actor {
    const val SYSTEM_ID = "system"
}

/**
 * One stored record of any conversation type: [data] holds the contract's `*Data` fields (sealed personal fields are
 * not in it); [clientId] null while it belongs to no client group (a mailbox, an item not filed yet).
 */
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
 * What a list filters on besides status and text: the contract's `client`, `entity` (a triage item's entity or one of a
 * thread's entity tags), `assignee` (also a mail's author), `mailbox`, `kind`, `channel`, `thread` (a message's thread)
 * `category` (a template's) and [coveredFor] (the member whose item the system gave to their cover).
 */
data class RecordFilters(
    val client: UUID? = null,
    val entity: UUID? = null,
    val assignee: String? = null,
    val mailbox: UUID? = null,
    val kind: String? = null,
    val channel: String? = null,
    val thread: UUID? = null,
    val category: String? = null,
    val coveredFor: String? = null,
    /** Triage items created before this instant with no first reply, still open (AF37 overdue); null: no such filter. */
    val overdueBefore: Instant? = null,
    /** Threads: `us` (the client wrote last) or `client` (the firm did), open threads only (AF13); null: no such filter. */
    val waiting: String? = null,
    /** Threads the client has waited on since before this instant, open and unanswered (AF13); null: no such filter. */
    val threadOverdueBefore: Instant? = null,
    /** Threads with an incoming message after this member's read marker (AF13, account id); null: no such filter. */
    val unreadFor: String? = null,
)

/** The list query of the contract: status, the filters, `q`, `sort` and the page. */
data class RecordQuery(
    val status: String? = null,
    val filters: RecordFilters = RecordFilters(),
    val q: String? = null,
    val sort: String? = null,
    val limit: Int = DEFAULT_LIMIT,
    val cursor: String? = null,
    /** Keyed indexes one of which the record's `label` must equal (a sender or subject under every key, P07); null: no such filter. */
    val indexes: List<String>? = null,
) {
    companion object {
        const val DEFAULT_LIMIT = 50
        const val MAX_LIMIT = 100

        /** `sort` field names every list accepts. */
        val SORT_KEYS = setOf("name", "createdAt", "updatedAt", "status", "receivedAt", "lastMessageAt")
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
