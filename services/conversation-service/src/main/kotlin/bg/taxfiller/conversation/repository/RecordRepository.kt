package bg.taxfiller.conversation.repository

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
