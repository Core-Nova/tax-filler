package bg.taxfiller.audit.repository

import bg.taxfiller.audit.entity.ChainHeadEntity
import bg.taxfiller.audit.entity.DecisionRecordEntity
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** The write side of the trail: append one row to a day's chain, under that day's lock. */
interface DecisionAppender {
    /** Holds the day's chain lock until the transaction ends, so two writers never take the same `seq`. */
    fun lockDay(day: LocalDate)

    fun exists(decisionId: UUID): Boolean

    /** The day's last row (`seq`, `hash`), or null when the day is empty. */
    fun head(day: LocalDate): ChainHeadEntity?

    /** Inserts the row; false when its decision id is already stored. */
    fun insert(row: DecisionRecordEntity): Boolean
}

/** Reads a day's chain in order, in pages, for verification. */
interface DecisionChainReader {
    fun page(
        day: LocalDate,
        afterSeq: Long,
        limit: Int,
    ): List<DecisionRecordEntity>
}

/** Position in the newest-first list of a subject's records. */
data class AccessQuery(
    val subject: String,
    val beforeTime: Instant?,
    val beforeId: UUID?,
    val limit: Int,
    /** Records to leave out, whatever they name as subject or owner (V22: the firm's confidential work). */
    val exclude: AccessExclusion = AccessExclusion(),
)

/** Values of `service`, `permission` and `resource_type` whose records a list leaves out (in the query, so pages stay full). */
data class AccessExclusion(
    val services: Set<String> = emptySet(),
    val permissions: Set<String> = emptySet(),
    val resourceTypes: Set<String> = emptySet(),
)

/** Position in the newest-first list of a firm's records. */
data class FirmAccessQuery(
    val firmId: String,
    val beforeTime: Instant?,
    val beforeId: UUID?,
    val limit: Int,
    /** Only the records of this client group (AF28, "who opened which client"); null for all. */
    val clientId: String? = null,
    /** AF04: what else narrows the list; every part is optional. */
    val filters: FirmAccessFilters = FirmAccessFilters(),
)

/**
 * AF04: the firm log's own filters: the acting party ([actorId], token `act.sub` else `sub`), one catalogue [permission],
 * the [result] (`allow` or `deny`) and decision time from [from] (included) to [to] (not included).
 */
data class FirmAccessFilters(
    val actorId: String? = null,
    val permission: String? = null,
    val result: String? = null,
    val from: Instant? = null,
    val to: Instant? = null,
)

/** Position in the newest-first list of staff actions (X18), with optional filters. */
data class StaffActionQuery(
    val beforeTime: Instant?,
    val beforeId: UUID?,
    val limit: Int,
    /** Only the records of this staff member (token `sub` or `act.sub`), an opaque id; null for all. */
    val staffId: String? = null,
    /** Only records of this catalogue permission (`admin.flags.write`); null for all. */
    val permission: String? = null,
)

/**
 * "Who saw my data": records about the person (`subject` or `owner` is them) made by someone else (the acting person,
 * `actor` or else `subject`, is not them), newest first.
 */
interface DecisionAccessReader {
    fun actedOnBySomeoneElse(query: AccessQuery): List<DecisionRecordEntity>

    /** A firm's access log: every record whose `firm_id` is the firm (and `client_id` the client, when asked), by anyone, newest first (AX11, AF28). */
    fun inFirm(query: FirmAccessQuery): List<DecisionRecordEntity>

    /** What staff did (X18): the records allowed to a staff bundle (`relationship` staff), by anyone on the platform, newest first. */
    fun staffActions(query: StaffActionQuery): List<DecisionRecordEntity>
}

/** Removes days past the retention period, through the database's own purge function. */
interface DecisionPurger {
    fun purgeBefore(cutoff: LocalDate): Long
}

/** Accounts their owner deleted (`user.deleted`). */
interface ErasedSubjectWriter {
    /** False when the subject was already marked. */
    fun markErased(
        userId: String,
        erasedAt: Instant,
    ): Boolean

    fun purgeErasedBefore(cutoff: Instant): Int
}
