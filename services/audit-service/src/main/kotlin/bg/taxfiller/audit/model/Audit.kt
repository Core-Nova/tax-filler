package bg.taxfiller.audit.model

import java.time.Instant
import java.time.LocalDate

/** What happened to one incoming decision record. */
enum class IngestOutcome {
    /** Appended to the day's chain. */
    STORED,

    /** Its decision id is already in the trail (a redelivery, or a relay that published twice). */
    DUPLICATE,
}

/** Where a record sits in the trail: its day of receipt, its place in that day's chain and the two hashes. */
data class ChainLink(
    val receivedAt: Instant,
    val day: LocalDate,
    val seq: Long,
    val prevHash: String,
    val hash: String,
)

/** Why a day's chain is broken, at the first row that does not fit. */
enum class ChainProblem(
    val code: String,
) {
    /** `seq` does not follow the previous row (a row is missing or was added out of order). */
    SEQ_GAP("seq_gap"),

    /** `prev_hash` is not the previous row's hash. */
    PREV_MISMATCH("prev_mismatch"),

    /** The stored hash is not the hash of the stored record (a field was changed). */
    HASH_MISMATCH("hash_mismatch"),
}

/** The outcome of recomputing one day's chain; [brokenAtSeq] and [problem] are set when it is not [ok]. */
data class ChainReport(
    val day: LocalDate,
    val records: Long,
    val ok: Boolean,
    val lastHash: String?,
    val brokenAtSeq: Long? = null,
    val problem: ChainProblem? = null,
)

/** Who acted on a person's data: why they could ([relationship], [bundle]; null on a refusal) and their opaque id. */
data class AccessActor(
    val relationship: String?,
    val bundle: String?,
    val id: String,
)

/** One line of "who saw my data": codes and opaque ids, never a name or a value. */
data class AccessEntry(
    val decisionId: String,
    val time: Instant,
    val actor: AccessActor,
    val service: String,
    val permission: String,
    val resourceType: String,
    val result: String,
    /** The client group the record was about (AF28); null outside a client and for older rows. */
    val clientId: String? = null,
)

/** Keyset position in the newest-first list: the time and decision id of the last entry already shown. */
data class AccessCursor(
    val time: Instant,
    val decisionId: String,
)

/** One page of entries and where the next one starts (null at the end). */
data class AccessPage(
    val items: List<AccessEntry>,
    val next: AccessCursor?,
)
