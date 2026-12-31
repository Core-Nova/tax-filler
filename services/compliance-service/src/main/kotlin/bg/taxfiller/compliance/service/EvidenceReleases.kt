package bg.taxfiller.compliance.service

import bg.taxfiller.compliance.event.ComplianceEventRecorder
import bg.taxfiller.compliance.event.EvidenceRelease
import bg.taxfiller.compliance.model.AmlFileKind
import bg.taxfiller.compliance.model.RecordChange
import bg.taxfiller.compliance.model.StoredRecord
import bg.taxfiller.compliance.repository.EvidenceReferences
import bg.taxfiller.messaging.EvidenceReleaseReasons
import java.util.UUID

/**
 * Tells document-service, which holds every firm file attached to an AML file, that it may let go
 * (`compliance.aml.evidence_released.v1`, ids and a code only): with `retention_ended` when the retention sweep deleted
 * the AML file, so the evidence is deleted too, and with `detached` when a reference left a draft or the draft was
 * deleted, so only the hold ends. Evidence another AML file of the firm still references is left out: it is released
 * with the last one. Runs in the transaction of the change, after the change is stored.
 */
class EvidenceReleases(
    private val references: EvidenceReferences,
    val events: ComplianceEventRecorder,
) {
    /** The retention sweep deleted [file]. */
    fun retentionEnded(file: StoredRecord) = release(file, documentsOf(file), null, EvidenceReleaseReasons.RETENTION_ENDED)

    /** A member's change: what [change] took off a draft, or everything of a deleted draft. */
    fun afterChange(change: RecordChange) {
        val before = change.before ?: return
        val left = documentsOf(before) - (change.after?.let(::documentsOf) ?: emptySet())
        release(before, left, change.caller.eventActorId, EvidenceReleaseReasons.DETACHED)
    }

    private fun release(
        file: StoredRecord,
        documents: Set<UUID>,
        actorId: String?,
        reason: String,
    ) {
        if (documents.isEmpty()) return
        val free = documents - references.referenced(file.firmId, documents)
        if (free.isNotEmpty()) events.evidenceReleased(actorId, EvidenceRelease(file.firmId, file.id, free.sorted(), reason))
    }

    /** Every firm file [file] references, superseded references included. */
    private fun documentsOf(file: StoredRecord): Set<UUID> =
        file.data
            .path(AmlFileKind.DOCUMENTS)
            .mapNotNull { uuidIn(it, DOCUMENT_ID) }
            .toSet()

    private companion object {
        const val DOCUMENT_ID = "documentId"
    }
}
