package bg.taxfiller.filing.model

import bg.taxfiller.security.authz.Permission

/** Every status a case can have (SKILL.md "Status machine"). [wire] is the value stored and sent. */
enum class CaseStatus(
    val wire: String,
    /** False once the data is frozen for filing or the case is over: answers, items and details are refused. */
    val dataEditable: Boolean = true,
) {
    IN_PROGRESS("in_progress"),
    READY_FOR_REVIEW("ready_for_review"),
    PREPARED("prepared"),
    AWAITING_CLIENT_APPROVAL("awaiting_client_approval"),
    APPROVED("approved"),
    FILING("filing", dataEditable = false),
    FILED("filed", dataEditable = false),

    /**
     * Not reached (PV20): a correction is a new case of kind `corrective` linked to the filed one, which stays `filed`
     * and frozen; correcting in place would reopen frozen data. Kept so stored values and the check constraint agree.
     */
    CORRECTING("correcting"),
    CLOSED("closed", dataEditable = false),
    ABANDONED("abandoned", dataEditable = false),
    ;

    /**
     * The return was never on its way to the tax office. A withdrawn health consent deletes from these; from `filing` on
     * the return is the person's record of what was filed (`correcting` keeps a filed return too).
     */
    val neverFiled: Boolean get() = this in NEVER_FILED

    /**
     * V49: the taxpayer may delete the return on their own. A prepared one too: nobody approved or filed it as far as the
     * product knows, and the person decides about their own copy (the draft purge, which nobody asks for, leaves it alone).
     */
    val deletable: Boolean get() = this in DELETABLE

    companion object {
        private val NEVER_FILED = setOf(IN_PROGRESS, READY_FOR_REVIEW, PREPARED, AWAITING_CLIENT_APPROVAL, APPROVED, ABANDONED)

        private val DELETABLE = setOf(IN_PROGRESS, READY_FOR_REVIEW, PREPARED, AWAITING_CLIENT_APPROVAL, ABANDONED)

        fun fromWire(value: String?): CaseStatus? = entries.firstOrNull { it.wire == value }
    }
}

/**
 * The transition table, in four layers, all unit-tested:
 * - [ALLOWED]: the whole machine, including the target machine of phase N;
 * - [VIA_ENDPOINT]: what `POST /v1/cases/{id}/transitions` may do today (a subset of [ALLOWED]; PV20 adds the
 *   self-reported `prepared`/`approved` to `filed`);
 * - [DROPS_ON_CHANGE]: statuses a data write sends back to `in_progress` (each is an [ALLOWED] transition);
 * - [permissionFor]: the permission a move needs on top of `case.write` (PV11: who sends, approves, submits).
 */
object CaseTransitions {
    val DROPS_ON_CHANGE: Set<CaseStatus> =
        setOf(
            CaseStatus.READY_FOR_REVIEW,
            CaseStatus.PREPARED,
            CaseStatus.AWAITING_CLIENT_APPROVAL,
            CaseStatus.APPROVED,
        )

    val ALLOWED: Map<CaseStatus, Set<CaseStatus>> =
        mapOf(
            CaseStatus.IN_PROGRESS to setOf(CaseStatus.READY_FOR_REVIEW, CaseStatus.ABANDONED),
            CaseStatus.READY_FOR_REVIEW to
                setOf(CaseStatus.PREPARED, CaseStatus.AWAITING_CLIENT_APPROVAL, CaseStatus.IN_PROGRESS, CaseStatus.ABANDONED),
            CaseStatus.PREPARED to
                setOf(CaseStatus.AWAITING_CLIENT_APPROVAL, CaseStatus.FILED, CaseStatus.IN_PROGRESS, CaseStatus.ABANDONED),
            CaseStatus.AWAITING_CLIENT_APPROVAL to setOf(CaseStatus.APPROVED, CaseStatus.IN_PROGRESS, CaseStatus.ABANDONED),
            CaseStatus.APPROVED to setOf(CaseStatus.FILING, CaseStatus.FILED, CaseStatus.IN_PROGRESS, CaseStatus.ABANDONED),
            CaseStatus.FILING to setOf(CaseStatus.FILED),
            CaseStatus.FILED to setOf(CaseStatus.CLOSED, CaseStatus.CORRECTING),
            CaseStatus.CORRECTING to setOf(CaseStatus.FILED),
            CaseStatus.CLOSED to emptySet(),
            CaseStatus.ABANDONED to emptySet(),
        )

    val VIA_ENDPOINT: Map<CaseStatus, Set<CaseStatus>> =
        mapOf(
            CaseStatus.IN_PROGRESS to setOf(CaseStatus.READY_FOR_REVIEW, CaseStatus.ABANDONED),
            CaseStatus.READY_FOR_REVIEW to setOf(CaseStatus.PREPARED, CaseStatus.AWAITING_CLIENT_APPROVAL, CaseStatus.ABANDONED),
            CaseStatus.PREPARED to setOf(CaseStatus.AWAITING_CLIENT_APPROVAL, CaseStatus.FILED, CaseStatus.ABANDONED),
            CaseStatus.AWAITING_CLIENT_APPROVAL to setOf(CaseStatus.APPROVED, CaseStatus.IN_PROGRESS, CaseStatus.ABANDONED),
            CaseStatus.APPROVED to setOf(CaseStatus.FILED, CaseStatus.ABANDONED),
        )

    /**
     * Moves that need more than `case.write`, by target status (a send-back is the one move keyed by its source too):
     * sending to the client is preparing (`filing.prepare`, held by a delegate with `filing:prepare`); approving and
     * sending back are the client's answer (`filing.approve`, in person); abandoning is `case.manage` (in person); the
     * moves into filing are submitting (`filing.submit`, in person). PV20: the taxpayer marks a prepared or approved return
     * filed after filing it with the NRA themselves (there is no NRA API); `filing` stays unreached.
     */
    private val NEEDS: Map<CaseStatus, Permission> =
        mapOf(
            CaseStatus.AWAITING_CLIENT_APPROVAL to Permission.FILING_PREPARE,
            CaseStatus.APPROVED to Permission.FILING_APPROVE,
            CaseStatus.ABANDONED to Permission.CASE_MANAGE,
            CaseStatus.FILING to Permission.FILING_SUBMIT,
            CaseStatus.FILED to Permission.FILING_SUBMIT,
        )

    /** The permission [from] to [to] needs besides `case.write`, or null when `case.write` is enough. */
    fun permissionFor(
        from: CaseStatus,
        to: CaseStatus,
    ): Permission? =
        if (from == CaseStatus.AWAITING_CLIENT_APPROVAL && to == CaseStatus.IN_PROGRESS) {
            Permission.FILING_APPROVE
        } else {
            NEEDS[to]
        }

    /** The one move that takes a note: the client sends the return back to whoever prepared it. */
    fun isSendBack(
        from: CaseStatus,
        to: CaseStatus,
    ): Boolean = from == CaseStatus.AWAITING_CLIENT_APPROVAL && to == CaseStatus.IN_PROGRESS

    fun isAllowed(
        from: CaseStatus,
        to: CaseStatus,
    ): Boolean = to in ALLOWED.getValue(from)

    fun isViaEndpoint(
        from: CaseStatus,
        to: CaseStatus,
    ): Boolean = to in (VIA_ENDPOINT[from] ?: emptySet())
}
