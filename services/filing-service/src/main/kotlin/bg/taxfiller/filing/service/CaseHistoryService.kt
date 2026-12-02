package bg.taxfiller.filing.service

import bg.taxfiller.filing.crypto.EncryptedValue
import bg.taxfiller.filing.crypto.FieldCipher
import bg.taxfiller.filing.entity.CaseHistoryRow
import bg.taxfiller.filing.event.SealingCaseHistoryRecorder
import bg.taxfiller.filing.model.CaseHistoryEvent
import bg.taxfiller.filing.model.HistoryKind
import bg.taxfiller.filing.repository.CaseHistoryRepository
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Permission
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.stereotype.Service
import java.util.UUID

/**
 * Read model of a case's history (PV18; the endpoint comes with PV19). The values are opened here, so the caller must
 * be allowed to see personal data whole: `case.personal.reveal`, the taxpayer in person; anyone else is refused.
 */
@Service
class CaseHistoryService(
    private val access: CaseAccessService,
    private val history: CaseHistoryRepository,
    private val cipher: FieldCipher,
    private val json: ObjectMapper,
) {
    /** The events of the case in the order they happened (gap-free sequence numbers from 1). */
    fun events(
        caseId: UUID,
        principal: Principal,
    ): List<CaseHistoryEvent> {
        access.authorize(caseId, principal, Permission.CASE_READ, Permission.CASE_PERSONAL_REVEAL)
        return history.forCase(caseId).map(::open)
    }

    private fun open(row: CaseHistoryRow) =
        CaseHistoryEvent(
            id = row.id,
            caseId = row.caseId,
            seq = row.seq,
            kind = HistoryKind.fromWire(row.kind),
            subject = row.subject,
            actorId = row.actorId,
            caseVersion = row.caseVersion,
            occurredAt = row.occurredAt,
            old = opened(row.old, row.caseId, SealingCaseHistoryRecorder.OLD),
            new = opened(row.new, row.caseId, SealingCaseHistoryRecorder.NEW),
        )

    private fun opened(
        value: EncryptedValue?,
        caseId: UUID,
        column: String,
    ): JsonNode? = value?.let { json.readTree(cipher.decrypt(it, caseId, column)) }
}
