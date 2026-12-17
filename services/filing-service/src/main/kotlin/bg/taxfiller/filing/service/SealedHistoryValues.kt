package bg.taxfiller.filing.service

import bg.taxfiller.filing.crypto.EncryptedValue
import bg.taxfiller.filing.crypto.FieldCipher
import bg.taxfiller.filing.entity.CaseHistoryRow
import bg.taxfiller.filing.event.SealingCaseHistoryRecorder
import bg.taxfiller.filing.model.ActorRole
import bg.taxfiller.filing.model.CaseHistoryEvent
import bg.taxfiller.filing.model.HistoryKind
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.stereotype.Service
import java.util.UUID

/** Opens sealed history values (the same cipher and column names the recorder seals with). */
@Service
class SealedHistoryValues(
    private val cipher: FieldCipher,
    private val json: ObjectMapper,
) {
    fun open(row: CaseHistoryRow) =
        CaseHistoryEvent(
            id = row.id,
            caseId = row.caseId,
            seq = row.seq,
            kind = HistoryKind.fromWire(row.kind),
            subject = row.subject,
            actorId = row.actorId,
            caseVersion = row.caseVersion,
            occurredAt = row.occurredAt,
            old = value(row.old, row.caseId, SealingCaseHistoryRecorder.OLD),
            new = value(row.new, row.caseId, SealingCaseHistoryRecorder.NEW),
            actorRole = ActorRole.fromWire(row.actorRole),
        )

    /** The stored answers as JSON trees, so they compare with replayed values. */
    fun tree(answers: Map<String, Any?>): Map<String, JsonNode> =
        answers.mapValues { (_, v) -> json.valueToTree<JsonNode>(v) }.filterValues { !it.isNull }

    private fun value(
        value: EncryptedValue?,
        caseId: UUID,
        column: String,
    ): JsonNode? = value?.let { json.readTree(cipher.decrypt(it, caseId, column)) }
}
