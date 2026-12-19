package bg.taxfiller.records

import com.fasterxml.jackson.annotation.JsonInclude

/**
 * A record type's lifecycle on the wire (contract `RecordKind` of each firm service, `GET /v1/record-kinds`, AF52):
 * what the Workflows page explains, made by [StateMachine.lifecycle] from the machine the service enforces.
 */
data class RecordLifecycle(
    val type: String,
    val initialStatus: String,
    val statuses: List<LifecycleStatus>,
    val transitions: List<LifecycleTransition>,
)

/** One status; [terminal] when no move leaves it. */
data class LifecycleStatus(
    val key: String,
    val tone: Tone,
    val terminal: Boolean,
)

/** One move as [Transition] declares it; [automatic] is set when only the system makes it, and names what makes it. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class LifecycleTransition(
    val key: String,
    val from: List<String>,
    val to: String,
    val permission: String,
    val input: List<String>,
    val automatic: String? = null,
)

/** The answer of `GET /v1/record-kinds`: every record type the service owns, in its registration order. */
data class RecordKindsPage(
    val kinds: List<RecordLifecycle>,
)
