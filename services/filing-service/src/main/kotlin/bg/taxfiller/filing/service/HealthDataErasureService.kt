package bg.taxfiller.filing.service

import bg.taxfiller.filing.crypto.EncryptedValue
import bg.taxfiller.filing.crypto.FieldCipher
import bg.taxfiller.filing.entity.CaseHistoryRow
import bg.taxfiller.filing.event.SealingCaseHistoryRecorder
import bg.taxfiller.filing.mapper.TaxpayerDetailsMapper
import bg.taxfiller.filing.model.CaseStatus
import bg.taxfiller.filing.model.HealthDataCatalogue
import bg.taxfiller.filing.model.HealthDataKeys
import bg.taxfiller.filing.model.HistoryChange
import bg.taxfiller.filing.model.HistoryKind
import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.filing.repository.CaseRepository
import bg.taxfiller.filing.repository.HealthDataRepository
import bg.taxfiller.filing.repository.TaxpayerDetailsRepository
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ObjectNode
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Propagation
import org.springframework.transaction.annotation.Transactional
import java.util.UUID

/**
 * Deletes the health data of an account's own cases after the `health_data` consent was withdrawn (V13, Art. 7(3) and
 * 17(1)(b) GDPR): the health answers with their history entries, the children's disability marks and the health details
 * (stored and in the sealed history), and the stored computations. A case that changed moves to a new version (and back
 * to `in_progress`, as any change does) with one `answer_cleared` entry `health_data` that carries no value. Idempotent.
 *
 * Left alone [verify]: cases held by an accountant workspace (the firm is a controller of its own), and cases whose data
 * is frozen (filing, filed, closed, abandoned: the return as filed is the person's record; owner decision).
 */
@Service
class HealthDataErasureService(
    private val cases: CaseRepository,
    private val health: HealthDataRepository,
    private val details: TaxpayerDetailsRepository,
    private val mapper: TaxpayerDetailsMapper,
    private val catalogue: HealthDataCatalogue,
    private val cipher: FieldCipher,
    private val json: ObjectMapper,
) {
    private val log = LoggerFactory.getLogger(HealthDataErasureService::class.java)

    @Transactional(propagation = Propagation.MANDATORY)
    fun erase(userId: UUID) {
        val own = cases.listFor(userId).filter { it.workspaceId == null }
        val (editable, frozen) = own.partition { CaseStatus.fromWire(it.status)?.dataEditable != false }
        val changed = editable.count { eraseCase(it, userId) }
        log.info("health data erased user={} cases={} changed={} frozen={}", userId, editable.size, changed, frozen.size)
    }

    /** Deletes the health data of one case; true when anything was there. */
    private fun eraseCase(
        case: TaxCase,
        actor: UUID,
    ): Boolean {
        val keys = catalogue.of(case.jurisdiction)
        val answers = health.deleteAnswers(case.id, keys.answerKeys)
        health.deleteAnswerHistory(case.id, keys.answerKeys)
        val detailsChanged = redactStoredDetails(case.id, keys, actor)
        redactDetailsHistory(case.id, keys)
        if (answers == 0 && !detailsChanged) return false
        val version = cases.bumpVersion(case.id, null, actor) ?: return true
        cases.recordHistory(HistoryChange(case.id, HistoryKind.ANSWER_CLEARED, HISTORY_SUBJECT, actor, version))
        health.deleteComputations(case.id)
        return true
    }

    private fun redactStoredDetails(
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

    private fun redactDetailsHistory(
        caseId: UUID,
        keys: HealthDataKeys,
    ) {
        health.detailsHistory(caseId).forEach { entry -> redactEntry(entry, keys) }
    }

    private fun redactEntry(
        entry: CaseHistoryRow,
        keys: HealthDataKeys,
    ) {
        val old = redacted(entry.old, entry.caseId, SealingCaseHistoryRecorder.OLD, keys)
        val new = redacted(entry.new, entry.caseId, SealingCaseHistoryRecorder.NEW, keys)
        if (old == null && new == null) return
        health.replaceHistoryValues(entry.id, old ?: entry.old, new ?: entry.new)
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
        /** Subject of the history entry that marks the deletion; no question key and no value. */
        const val HISTORY_SUBJECT = "health_data"
        const val CHILDREN = "children"
        const val DISABLED = "disabled"
        const val DECISION = "disabilityDecision"
        const val DETAILS = "details"
    }
}
