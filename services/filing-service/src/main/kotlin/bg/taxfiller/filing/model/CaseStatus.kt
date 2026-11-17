package bg.taxfiller.filing.model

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
    CORRECTING("correcting"),
    CLOSED("closed", dataEditable = false),
    ABANDONED("abandoned", dataEditable = false),
    ;

    companion object {
        fun fromWire(value: String?): CaseStatus? = entries.firstOrNull { it.wire == value }
    }
}

/**
 * The transition table, in three layers, all unit-tested:
 * - [ALLOWED]: the whole machine, including the target machine of phase N;
 * - [VIA_ENDPOINT]: what `POST /cases/{id}/transitions` may do today (a subset of [ALLOWED]);
 * - [DROPS_ON_CHANGE]: statuses a data write sends back to `in_progress` (each is an [ALLOWED] transition).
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
            CaseStatus.PREPARED to setOf(CaseStatus.IN_PROGRESS, CaseStatus.ABANDONED),
            CaseStatus.AWAITING_CLIENT_APPROVAL to setOf(CaseStatus.APPROVED, CaseStatus.IN_PROGRESS, CaseStatus.ABANDONED),
            CaseStatus.APPROVED to setOf(CaseStatus.FILING, CaseStatus.IN_PROGRESS, CaseStatus.ABANDONED),
            CaseStatus.FILING to setOf(CaseStatus.FILED),
            CaseStatus.FILED to setOf(CaseStatus.CLOSED, CaseStatus.CORRECTING),
            CaseStatus.CORRECTING to setOf(CaseStatus.FILED),
            CaseStatus.CLOSED to emptySet(),
            CaseStatus.ABANDONED to emptySet(),
        )

    val VIA_ENDPOINT: Map<CaseStatus, Set<CaseStatus>> =
        mapOf(
            CaseStatus.IN_PROGRESS to setOf(CaseStatus.READY_FOR_REVIEW, CaseStatus.ABANDONED),
            CaseStatus.READY_FOR_REVIEW to setOf(CaseStatus.PREPARED, CaseStatus.ABANDONED),
            CaseStatus.PREPARED to setOf(CaseStatus.ABANDONED),
        )

    fun isAllowed(
        from: CaseStatus,
        to: CaseStatus,
    ): Boolean = to in ALLOWED.getValue(from)

    fun isViaEndpoint(
        from: CaseStatus,
        to: CaseStatus,
    ): Boolean = to in (VIA_ENDPOINT[from] ?: emptySet())
}
