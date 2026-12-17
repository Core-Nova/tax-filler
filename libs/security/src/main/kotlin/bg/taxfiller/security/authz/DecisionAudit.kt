package bg.taxfiller.security.authz

import java.time.Clock
import java.util.UUID
import java.util.concurrent.ThreadLocalRandom

/**
 * Writes one [DecisionRecord] so it reaches the audit trail (in a service: a row of its transactional outbox). Throws
 * when the record could not be written; the caller decides whether the request may go on without it.
 */
fun interface DecisionRecorder {
    fun record(record: DecisionRecord)

    companion object {
        /** For a service with no way to write records: every record is lost, so staff and delegates are refused. */
        val UNAVAILABLE: DecisionRecorder = DecisionRecorder { throw IllegalStateException("no decision recorder wired") }
    }
}

/** Counts what happened to the records of one service: written, left out by sampling, or lost. */
interface DecisionMetrics {
    fun recorded()

    fun sampledOut()

    fun lost()

    companion object {
        val NONE: DecisionMetrics =
            object : DecisionMetrics {
                override fun recorded() = Unit

                override fun sampledOut() = Unit

                override fun lost() = Unit
            }
    }
}

/**
 * Which allows of an owner on their own data are kept. Every other decision (delegates, staff, services, every deny) is
 * always kept. A permission is a read when one of its segments after the resource is `read` (`case.read`,
 * `audit.read.own`); everything else, `case.personal.reveal` included, counts as a write.
 */
data class DecisionSampling(
    val ownerReadRate: Double = DEFAULT_OWNER_READ_RATE,
    val ownerWriteRate: Double = DEFAULT_OWNER_WRITE_RATE,
) {
    init {
        require(ownerReadRate in 0.0..1.0 && ownerWriteRate in 0.0..1.0) { "sampling rates are between 0 and 1" }
    }

    /** True when [record] is kept for a [draw] in `[0, 1)`: always unless it is an owner's allow, then `draw < rate`. */
    fun keeps(
        record: DecisionRecord,
        draw: Double,
    ): Boolean {
        if (!record.allowed || record.relationship != RelationshipKind.OWNER.key) return true
        return draw < if (isRead(record.permission)) ownerReadRate else ownerWriteRate
    }

    companion object {
        const val DEFAULT_OWNER_READ_RATE = 0.0
        const val DEFAULT_OWNER_WRITE_RATE = 1.0

        fun isRead(permissionKey: String): Boolean = permissionKey.split('.').drop(1).contains("read")
    }
}

/** What [DecisionAudit.audit] did with one decision. */
enum class AuditOutcome {
    RECORDED,
    SAMPLED_OUT,

    /** Not written, and the request may go on (an owner, a service). */
    LOST,

    /** Not written, and the request must be refused (503 `audit_unavailable`): staff or a delegate. */
    UNAVAILABLE,
}

/** The request a decision belongs to: its `X-Request-Id` and trace id, when there is one. */
data class RequestTrace(
    val requestId: String? = null,
    val traceId: String? = null,
) {
    companion object {
        val NONE = RequestTrace()
    }
}

/** Where random draws and record ids come from; tests pass fixed ones. */
interface AuditRandomness {
    fun draw(): Double

    fun newId(): UUID

    companion object {
        val DEFAULT: AuditRandomness =
            object : AuditRandomness {
                override fun draw(): Double = ThreadLocalRandom.current().nextDouble()

                override fun newId(): UUID = UUID.randomUUID()
            }
    }
}

/**
 * Turns every access decision into a [DecisionRecord], samples owners' own allows, writes the rest through the
 * [DecisionRecorder] and counts the outcome. One place for the rule "fail closed for staff and delegates": a record
 * that cannot be written refuses their request; an owner's request goes on and the loss is counted.
 */
class DecisionAudit(
    private val recorder: DecisionRecorder,
    private val service: String,
    private val sampling: DecisionSampling = DecisionSampling(),
    private val metrics: DecisionMetrics = DecisionMetrics.NONE,
    private val clock: Clock = Clock.systemUTC(),
    private val randomness: AuditRandomness = AuditRandomness.DEFAULT,
) {
    fun audit(
        input: DecisionInput,
        trace: RequestTrace = RequestTrace.NONE,
    ): AuditOutcome {
        val record = DecisionRecords.of(input, DecisionMeta(randomness.newId(), clock.instant(), service, trace.requestId, trace.traceId))
        if (!sampling.keeps(record, randomness.draw())) {
            metrics.sampledOut()
            return AuditOutcome.SAMPLED_OUT
        }
        val written = runCatching { recorder.record(record) }.isSuccess
        if (written) {
            metrics.recorded()
            return AuditOutcome.RECORDED
        }
        metrics.lost()
        return if (failsClosed(input.subject, input.decision)) AuditOutcome.UNAVAILABLE else AuditOutcome.LOST
    }

    companion object {
        /**
         * True when a lost record must refuse the request: an allow through a delegate, a custodian (AC01: an accountant
         * working on a managed taxpayer's data), a staff role or a firm role (AX05: members work on other people's
         * data), or a deny of a person acting for someone else (an actor),
         * holding a staff role, or acting as a member of their active firm. A portal contact on their own client's data
         * is like an owner: recorded, but a lost record does not refuse.
         */
        fun failsClosed(
            subject: Subject,
            decision: Decision,
        ): Boolean =
            when (decision) {
                is Decision.Allow -> decision.relationship in FAIL_CLOSED_ALLOWS
                is Decision.Deny ->
                    subject is Subject.Person &&
                        (subject.actor != null || subject.roles.any { it.kind == RoleKind.STAFF } || isMember(subject))
            }

        private val FAIL_CLOSED_ALLOWS =
            setOf(RelationshipKind.DELEGATE, RelationshipKind.CUSTODIAN, RelationshipKind.STAFF, RelationshipKind.MEMBER)

        private fun isMember(subject: Subject.Person): Boolean =
            subject.ws != null && subject.wsRoles.any { it != FirmCandidates.CONTACT_ROLE }
    }
}
