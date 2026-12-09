package bg.taxfiller.conversation.repository

import bg.taxfiller.conversation.entity.CommentRow
import bg.taxfiller.conversation.entity.InboundMessageRow
import bg.taxfiller.conversation.entity.MailboxTokenRow
import bg.taxfiller.conversation.entity.RecordRow
import bg.taxfiller.conversation.entity.SealedRow
import bg.taxfiller.conversation.model.RecordQuery
import java.time.Instant
import java.util.UUID

/**
 * One page of a list: the contract's filters, where it starts, and whose view it is. Records of restricted clients
 * are left out unless [viewerSub] is assigned to them or [seeRestricted] (the caller holds `client.restricted.read`).
 */
data class ListFilter(
    val query: RecordQuery,
    val offset: Int,
    val viewerSub: String,
    val seeRestricted: Boolean,
)

/** Reads the record tables. Every query filters by firm as well; row-level security is the second line. */
interface RecordReader {
    fun find(
        table: String,
        firmId: UUID,
        id: UUID,
    ): RecordRow?

    /** As [find], locking the row until the transaction ends (edits, moves and deletes). */
    fun findForUpdate(
        table: String,
        firmId: UUID,
        id: UUID,
    ): RecordRow?

    /** One page plus one row more, so the caller knows whether another page follows. */
    fun page(
        table: String,
        firmId: UUID,
        filter: ListFilter,
    ): List<RecordRow>

    /** Records per status for the same filter without its `status`. */
    fun counts(
        table: String,
        firmId: UUID,
        filter: ListFilter,
    ): Map<String, Int>

    /** Records of [table] whose `data` field [field] (one of [JdbcRecordRepository.FIELDS]) is [value]. */
    fun withField(
        table: String,
        firmId: UUID,
        field: String,
        value: String,
    ): List<RecordRow>
}

/** Writes the record tables; the service checks the version and the lock first. */
interface RecordWriter {
    fun insert(
        table: String,
        row: RecordRow,
    )

    fun update(
        table: String,
        row: RecordRow,
    )

    fun delete(
        table: String,
        firmId: UUID,
        id: UUID,
    )
}

/** The sealed personal fields of records (`sealed_content`), one row per record. */
interface SealedStore {
    fun put(row: SealedRow)

    /** Erases the sealed fields of one record (a deleted comment's text). */
    fun delete(
        firmId: UUID,
        recordType: String,
        recordId: UUID,
    )

    /** The rows of [ids] of [recordType], by record id. */
    fun find(
        firmId: UUID,
        recordType: String,
        ids: Collection<UUID>,
    ): Map<UUID, SealedRow>
}

/** The mailboxes' inbound tokens, by hash. */
interface MailboxTokens {
    fun add(row: MailboxTokenRow)

    /** Revokes every token of [mailboxId]. */
    fun revoke(
        firmId: UUID,
        mailboxId: UUID,
    )

    /**
     * The mailbox of a token hash, in a transaction with no firm bound: the one row of [tokenHash] is opened for
     * reading on purpose (`app.inbound_token`), nothing else.
     */
    fun route(tokenHash: String): MailboxTokenRow?
}

/** Provider messages already taken in, so a repeat makes nothing. */
interface InboundMessages {
    fun find(
        firmId: UUID,
        providerMessageId: String,
    ): InboundMessageRow?

    fun add(row: InboundMessageRow)
}

/** Snoozed triage items whose time has come, across firms (the sweep), then handled one by one in their firm. */
interface SnoozeSweepReader {
    /** Up to [limit] (firm, item) pairs of snoozed items due at [now]; opened for reading on purpose (`app.sweep`). */
    fun due(
        now: Instant,
        limit: Int,
    ): List<Pair<UUID, UUID>>
}

/** Who in a firm may be mentioned: active members (identity's member events) and who is assigned to a restricted client. */
interface MemberDirectory {
    /** The subs of [subs] that are active members of [firmId] (a member this service has not heard of is not). */
    fun active(
        firmId: UUID,
        subs: Collection<String>,
    ): Set<String>

    /** The subs assigned to [clientId] when it is restricted, or null when it is not restricted. */
    fun restrictedTo(
        firmId: UUID,
        clientId: UUID,
    ): Set<String>?
}

/** The comments (`comment`), firm-scoped. Their text is sealed apart ([SealedStore], type `comment`). */
interface CommentStore {
    fun find(
        firmId: UUID,
        id: UUID,
    ): CommentRow?

    /** As [find], locking the row until the transaction ends (edits and deletes). */
    fun findForUpdate(
        firmId: UUID,
        id: UUID,
    ): CommentRow?

    /** Up to [limit] comments of [record], oldest first, from [offset]. */
    fun page(
        firmId: UUID,
        record: String,
        offset: Int,
        limit: Int,
    ): List<CommentRow>

    fun insert(row: CommentRow)

    fun update(row: CommentRow)
}

/** Scheduled mail whose time has come, across firms (the schedule sweep), then sent one by one in their firm. */
interface MailScheduleReader {
    /** Up to [limit] (firm, mail) pairs of scheduled mail due at [now]; opened for reading on purpose (`app.sweep`). */
    fun due(
        now: Instant,
        limit: Int,
    ): List<Pair<UUID, UUID>>
}

/** A client group's portal contacts (practice's `practice.portal.access_changed.v1`, read in the caller's firm). */
interface PortalContacts {
    /** The account ids of [clientId]'s portal contacts, sorted (every contact may write in the client's chat). */
    fun of(
        firmId: UUID,
        clientId: UUID,
    ): List<String>
}
