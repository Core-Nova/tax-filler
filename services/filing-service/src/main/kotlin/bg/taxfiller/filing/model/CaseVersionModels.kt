package bg.taxfiller.filing.model

import bg.taxfiller.filing.TaxCase
import com.fasterxml.jackson.databind.JsonNode
import java.time.Instant

/**
 * One line of a case's timeline (PV19): what kind of change, when, at which case version and in what capacity the actor
 * acted. Never a name and never a value, except the two statuses of a status change (stable keys, no personal data).
 */
data class TimelineEntry(
    val seq: Int,
    val kind: HistoryKind,
    val at: Instant,
    val caseVersion: Int?,
    /** A stable key (question key, `docType:documentId`, `status`, a version number); never a personal value. */
    val subject: String?,
    val actorRole: ActorRole,
    val statusFrom: String? = null,
    val statusTo: String? = null,
)

/**
 * The timeline of a case. [complete] is false when the answers stored today cannot be rebuilt from the history (the
 * case was answered before the history existed): comparing then shows only what the history holds and restoring is refused.
 */
data class CaseTimeline(
    val currentVersion: Int,
    val complete: Boolean,
    val entries: List<TimelineEntry>,
)

/** How one answer differs between two versions: `added` (only in the later), `removed` (only in the earlier) or `changed`. */
enum class ChangeType(
    val wire: String,
) {
    ADDED("added"),
    REMOVED("removed"),
    CHANGED("changed"),
}

/** One answer that differs between the two versions compared; [before] and [after] are null where there was none. */
data class AnswerDiff(
    val key: String,
    val change: ChangeType,
    val before: JsonNode?,
    val after: JsonNode?,
)

/** One form row whose value differs between the stored computations of the two versions. */
data class FormRowDiff(
    val code: String,
    /** The row's label `{bg, en}` as the engine gave it. */
    val label: JsonNode?,
    val change: ChangeType,
    val before: String?,
    val after: String?,
)

/**
 * Two versions of a case side by side. [formRows] is null when either version has no stored computation (a result is
 * stored only for versions someone looked at); [versionsWithoutComputation] names those versions.
 */
data class VersionComparison(
    val from: Int,
    val to: Int,
    val complete: Boolean,
    val answers: List<AnswerDiff>,
    val formRows: List<FormRowDiff>?,
    val versionsWithoutComputation: List<Int>,
)

/** A restore that was applied: the case after it, the version restored and how many answers changed. */
data class RestoreOutcome(
    val case: TaxCase,
    val fromVersion: Int,
    val changed: Int,
)
