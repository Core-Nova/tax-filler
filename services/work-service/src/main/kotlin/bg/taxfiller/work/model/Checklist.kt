package bg.taxfiller.work.model

import bg.taxfiller.records.RecordLock
import java.time.Instant
import java.util.UUID

/** One checklist step: [doneBy] (account id) and [doneAt] are set by the server when it is ticked. */
data class ChecklistStep(
    val text: String,
    val done: Boolean,
    val doneBy: String? = null,
    val doneAt: Instant? = null,
)

/** The checklist of a job, versioned on its own. */
data class StoredChecklist(
    val jobId: UUID,
    val firmId: UUID,
    val version: Int,
    val steps: List<ChecklistStep>,
    val updatedAt: Instant,
)

/** A checklist as a caller sees it: locked with its job (`job_filed`). */
data class ChecklistView(
    val checklist: StoredChecklist,
    val lock: RecordLock?,
)
