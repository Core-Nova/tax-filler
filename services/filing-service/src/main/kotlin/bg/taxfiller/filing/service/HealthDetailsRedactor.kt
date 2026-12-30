package bg.taxfiller.filing.service

import bg.taxfiller.filing.crypto.EncryptedValue
import bg.taxfiller.filing.crypto.FieldCipher
import bg.taxfiller.filing.entity.CaseHistoryRow
import bg.taxfiller.filing.event.SealingCaseHistoryRecorder
import bg.taxfiller.filing.mapper.TaxpayerDetailsMapper
import bg.taxfiller.filing.model.HealthDataKeys
import bg.taxfiller.filing.repository.HealthDataRepository
import bg.taxfiller.filing.repository.TaxpayerDetailsRepository
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ObjectNode
import org.springframework.stereotype.Component
import java.util.UUID

/**
 * Takes the health data out of "Your details" of one case ([HealthDataErasureService]): the children's disability marks
 * and the health details, in the stored details and in every sealed `details_changed` history value.
 */
@Component
class HealthDetailsRedactor(
    private val health: HealthDataRepository,
    private val details: TaxpayerDetailsRepository,
    private val mapper: TaxpayerDetailsMapper,
    private val cipher: FieldCipher,
    private val json: ObjectMapper,
) {
    /** True when the stored details held health data. */
    fun redactStored(
        caseId: UUID,
        keys: HealthDataKeys,
        actor: UUID,
    ): Boolean {
        val row = details.find(caseId) ?: return false
        val stored = mapper.toModel(row)
        val redacted = keys.withoutHealthData(stored)
        if (redacted == stored) return false
        details.save(mapper.toRow(caseId, redacted, actor))
        return true
    }

    /** True when an earlier version of the details held health data. */
    fun redactHistory(
        caseId: UUID,
        keys: HealthDataKeys,
    ): Boolean = health.detailsHistory(caseId).count { redactEntry(it, keys) } > 0

    private fun redactEntry(
        entry: CaseHistoryRow,
        keys: HealthDataKeys,
    ): Boolean {
        val old = redacted(entry.old, entry.caseId, SealingCaseHistoryRecorder.OLD, keys)
        val new = redacted(entry.new, entry.caseId, SealingCaseHistoryRecorder.NEW, keys)
        if (old == null && new == null) return false
        health.replaceHistoryValues(entry.id, old ?: entry.old, new ?: entry.new)
        return true
    }

    /** The sealed details snapshot without health data, sealed again; null when it held none. */
    private fun redacted(
        sealed: EncryptedValue?,
        caseId: UUID,
        column: String,
        keys: HealthDataKeys,
    ): EncryptedValue? {
        if (sealed == null) return null
        val node = json.readTree(cipher.decrypt(sealed, caseId, column)) as? ObjectNode ?: return null
        if (!strip(node, keys)) return null
        return cipher.encrypt(json.writeValueAsString(node), caseId, column)
    }

    /** Clears the children's disability marks and removes the health details from a details snapshot; true when it changed. */
    private fun strip(
        node: ObjectNode,
        keys: HealthDataKeys,
    ): Boolean {
        var changed = false
        node.get(CHILDREN)?.filterIsInstance<ObjectNode>()?.forEach { child ->
            if (child.path(DISABLED).asBoolean(false) || hasValue(child.get(DECISION))) changed = true
            child.put(DISABLED, false)
            child.remove(DECISION)
        }
        val values = node.get(DETAILS) as? ObjectNode ?: return changed
        val health = keys.details.keys.filter { values.has(it) && keys.isHealthDetail(it, values.get(it).asText()) }
        if (health.isNotEmpty()) changed = true
        values.remove(health)
        return changed
    }

    private fun hasValue(node: JsonNode?): Boolean = node != null && !node.isNull

    private companion object {
        const val CHILDREN = "children"
        const val DISABLED = "disabled"
        const val DECISION = "disabilityDecision"
        const val DETAILS = "details"
    }
}
