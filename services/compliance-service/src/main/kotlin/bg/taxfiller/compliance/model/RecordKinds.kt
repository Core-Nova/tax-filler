package bg.taxfiller.compliance.model

import bg.taxfiller.records.LockReason
import bg.taxfiller.records.RecordLifecycle
import bg.taxfiller.records.RecordLock
import bg.taxfiller.records.StateMachine
import bg.taxfiller.records.Tone
import bg.taxfiller.records.Transition
import bg.taxfiller.security.authz.DenyReason
import java.time.Period
import java.util.UUID

/**
 * One compliance record type: where it is stored, its state machine, who may change it. A new type is a new
 * implementation registered in [RecordKinds], never a new branch in the services.
 */
interface RecordKind {
    /** The record `type` on the wire, in history lines and in `@Requires` (`aml_file`). */
    val type: String

    /** Its table (one of [RecordTables.ALL]). */
    val table: String

    val machine: StateMachine<TransitionContext>
    val initialStatus: String

    /** Catalogue key needed to create, edit and delete it. */
    val writePermission: String

    /** Fields the server fills or that change by their own operations; ignored when a `PATCH` sends them. */
    val readOnlyFields: Set<String> get() = emptySet()

    /** Fields of `data` the server keeps for itself (keyed search indexes): never in a response or a history line. */
    val indexFields: Set<String> get() = emptySet()

    /**
     * Personal fields of `data` (answers, owners): stored sealed with the field key in `sealed_content`, never in the
     * `data` column, and put back into `data` only for the response.
     */
    val sealedFields: Set<String> get() = emptySet()

    /** The client group [record] belongs to, as the decision function sees it. */
    fun clientOf(record: StoredRecord): UUID? = record.clientId

    /** Why the record itself no longer changes (its own status), or null. */
    fun ownLock(record: StoredRecord): RecordLock? = null

    /** Whether its moves go on while [ownLock] holds (a submitted file is still approved or rejected). */
    val movesWhenLocked: Boolean get() = false

    /**
     * Machines the service moves records with outside `/transitions` (an event, a sweep, a command's own route): the
     * logic that makes those moves asks them, and `GET /v1/record-kinds` serves them with [machine]'s (AF52).
     */
    val otherMoves: List<StateMachine<*>> get() = emptyList()

    /** The lifecycle `GET /v1/record-kinds` serves: [machine] and [otherMoves], never a copy. */
    fun lifecycle(): RecordLifecycle = machine.lifecycle(initialStatus, otherMoves)
}

/** The tables of the record types; repositories accept no other names. */
object RecordTables {
    const val AML_FILE = "aml_file"
    val ALL = setOf(AML_FILE)
}

/** Catalogue keys used here (contracts/permissions/catalogue.yaml). */
object CompliancePermissions {
    const val AML_READ = "aml.read"
    const val AML_WRITE = "aml.write"
    const val AML_APPROVE = "aml.approve"
    const val CLIENT_RESTRICTED_READ = "client.restricted.read"
}

/** The checks of an AML file (demo `AML_CHECKS`, contract `CheckKey`). `partner` only for a high rating, set by approval. */
object AmlChecks {
    const val ID = "id"
    const val REG = "reg"
    const val UBO = "ubo"
    const val FUNDS = "funds"
    const val PEP = "pep"
    const val RATING = "rating"
    const val PARTNER = "partner"

    /** Every check a file needs before it is submitted, in the demo's order. */
    val REQUIRED = listOf(ID, REG, UBO, FUNDS, PEP, RATING)
    val ALL = REQUIRED + PARTNER
}

/** Risk ratings (contract `RiskRating`). */
object RiskRatings {
    const val LOW = "low"
    const val MEDIUM = "medium"
    const val HIGH = "high"
    val ALL = listOf(LOW, MEDIUM, HIGH)
}

/**
 * AML (ЗМИП) file of a client group (contract statuses): draft → submitted (`submit`, every check done and a rating
 * set) → approved (`approve`) or rejected (`reject`, with a comment); approved → rereview (`rereview`, a new review
 * round: the one before is kept, the checks start again) → submitted. A high rating is approved only by a role holding `aml.approve`
 * (`partner_only`); the preparer never decides their own file (`reviewer_must_differ`). Submitted, approved and
 * rejected files no longer change. Answers and owners are personal data and stay sealed.
 */
object AmlFileKind : RecordKind {
    const val DRAFT = "draft"
    const val SUBMITTED = "submitted"
    const val APPROVED = "approved"
    const val REJECTED = "rejected"
    const val REREVIEW = "rereview"

    const val CLIENT_ID = "clientId"
    const val RATING = "rating"
    const val RATING_REASONS = "ratingReasons"
    const val ANSWERS = "answers"
    const val CHECKS = "checks"
    const val OWNERS = "owners"
    const val DOCUMENTS = "documents"
    const val PREPARED_BY = "preparedBy"
    const val APPROVED_BY = "approvedBy"
    const val LAST_REVIEW = "lastReview"
    const val NEXT_REVIEW = "nextReview"
    const val SUBMITTED_AT = "submittedAt"
    const val APPROVED_AT = "approvedAt"
    const val KEEP_UNTIL = "keepUntil"

    /** What `keepUntil` comes from once a partner changed it ([RetentionDates]). */
    const val RETENTION = "retention"

    /** A partner's hold: while it is there the retention sweep leaves the file alone. */
    const val HOLD = "hold"
    const val OWNER_INDEX = "ownerIndex"
    const val COMMENT = "comment"

    /** Statuses of a file that is still open: a client group has at most one (409 `duplicate`). */
    val OPEN = setOf(DRAFT, SUBMITTED, REREVIEW)

    override val type = "aml_file"
    override val table = RecordTables.AML_FILE
    override val initialStatus = DRAFT
    override val writePermission = CompliancePermissions.AML_WRITE
    override val sealedFields = setOf(ANSWERS, OWNERS)
    override val indexFields = setOf(OWNER_INDEX)
    override val movesWhenLocked = true
    override val readOnlyFields =
        setOf(CLIENT_ID, RATING, RATING_REASONS, ANSWERS, CHECKS, OWNERS, DOCUMENTS, PREPARED_BY, APPROVED_BY, OWNER_INDEX) +
            setOf(SUBMITTED_AT, APPROVED_AT, KEEP_UNTIL, RETENTION, HOLD)

    override val machine =
        StateMachine<TransitionContext>(
            type,
            mapOf(
                DRAFT to Tone.NEUTRAL,
                SUBMITTED to Tone.INFO,
                APPROVED to Tone.SUCCESS,
                REJECTED to Tone.DANGER,
                REREVIEW to Tone.WARNING,
            ),
            listOf(
                Transition("submit", setOf(DRAFT, REREVIEW), SUBMITTED, CompliancePermissions.AML_WRITE),
                Transition("approve", setOf(SUBMITTED), APPROVED, CompliancePermissions.AML_WRITE, guard = ::approveGuard),
                Transition("reject", setOf(SUBMITTED), REJECTED, CompliancePermissions.AML_WRITE, listOf(COMMENT), ::reviewerGuard),
                Transition("rereview", setOf(APPROVED), REREVIEW, CompliancePermissions.AML_WRITE),
            ),
        )

    override fun ownLock(record: StoredRecord): RecordLock? =
        when (record.status) {
            SUBMITTED -> RecordLock(LockReason.AML_SUBMITTED, record.updatedAt)
            APPROVED -> RecordLock(LockReason.AML_APPROVED, record.updatedAt)
            REJECTED -> RecordLock(LockReason.AML_REJECTED, record.updatedAt)
            else -> null
        }

    /** The file's rating, or null while it has none. */
    fun ratingOf(record: StoredRecord): String? =
        record.data
            .path(RATING)
            .takeIf { it.isTextual }
            ?.asText()

    /** The preparer (who submitted it) never decides their own file. */
    private fun reviewerGuard(context: TransitionContext): String? {
        val preparer =
            context.record.data
                .path(PREPARED_BY)
                .asText("")
        return if (context.caller.principal != null && preparer == context.caller.sub) DenyReason.REVIEWER_MUST_DIFFER.code else null
    }

    /** As [reviewerGuard]; a high rating also needs a role holding `aml.approve` (partner only in the catalogue). */
    private fun approveGuard(context: TransitionContext): String? {
        reviewerGuard(context)?.let { return it }
        val high = ratingOf(context.record) == RiskRatings.HIGH
        return if (high && context.caller.principal != null && !context.caller.may(CompliancePermissions.AML_APPROVE)) {
            DenyReason.PARTNER_ONLY.code
        } else {
            null
        }
    }
}

/** Every record type of the service, by type key (the `resource` of `@Requires`). */
class RecordKinds(
    kinds: List<RecordKind>,
) {
    private val byType = kinds.associateBy { it.type }

    fun of(type: String): RecordKind? = byType[type]

    /** Every kind in registration order (the record kinds endpoint, AF52). */
    val all: List<RecordKind> = kinds

    companion object {
        val ALL = RecordKinds(listOf(AmlFileKind))
    }
}

/**
 * The review rules the service applies `[verify]`: the next review after an approval by rating, and the oldest
 * register extract the `reg` check takes. Placeholders from the demo until checked against ЗМИП and its rules; set
 * in config (`taxfiller.compliance.review.*`).
 */
data class ReviewPolicy(
    val intervals: Map<String, Period>,
    val extractMaxAge: Period,
    /** How long before its review date an approved file's reminder goes out (a product default, not a legal rule). */
    val reminderLead: Period = Period.ofDays(DEFAULT_REMINDER_LEAD_DAYS),
) {
    /** The interval to the next review for [rating]; a file with no rating is reviewed as `medium`. */
    fun intervalFor(rating: String?): Period = intervals[rating] ?: intervals.getValue(RiskRatings.MEDIUM)

    companion object {
        const val DEFAULT_REMINDER_LEAD_DAYS = 30
    }
}

/** The client statuses of practice-service this service reacts to (`practice.client.status_changed.v1`). */
object ClientStatuses {
    /** Not a client yet: no relationship began. practice-service announces a status only when it changes. */
    const val PROSPECT = "prospect"

    /** V47: a prospect that will not become a client: nothing will end later, so the period starts then `[verify]`. */
    const val LOST = "lost"

    /** The relationship runs, also while the client is being handed over: the files have no end date. */
    val RUNNING = setOf("client", "leaving")

    /** The relationship ended: the client's files are kept for the retention period, then deleted. */
    const val FORMER = "former"
}
