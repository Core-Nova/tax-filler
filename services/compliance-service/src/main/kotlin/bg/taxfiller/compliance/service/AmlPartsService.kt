package bg.taxfiller.compliance.service

import bg.taxfiller.compliance.model.AmlChecks
import bg.taxfiller.compliance.model.AmlFileKind
import bg.taxfiller.compliance.model.ExtractTooOldException
import bg.taxfiller.compliance.model.RecordView
import bg.taxfiller.compliance.model.ReviewPolicy
import bg.taxfiller.compliance.model.ScreeningProvider
import bg.taxfiller.compliance.model.ScreeningRequest
import bg.taxfiller.compliance.model.StoredRecord
import bg.taxfiller.compliance.model.ValidationFailedException
import bg.taxfiller.records.DuplicateRecordException
import bg.taxfiller.records.MergePatch
import bg.taxfiller.web.NotFoundException
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ArrayNode
import com.fasterxml.jackson.databind.node.ObjectNode
import java.time.LocalDate
import java.util.UUID

/** The result of one check as the caller records it (contract `AmlCheckInput`). */
data class CheckResult(
    val done: Boolean,
    val evidenceDate: LocalDate?,
    val note: String?,
)

/** A part added with an `Idempotency-Key`: the key, the request body as sent (for its hash) and the part itself. */
data class AddedPart(
    val key: UUID,
    val requestBody: String,
    val part: ObjectNode,
)

/**
 * The parts of an AML file, each changed at the version read (`If-Match`) like an edit, with a history line naming the
 * part only: the risk answers (the rating follows), one check, beneficial owners (sealed with the answers) and
 * references to documents in document-service. Adding an owner or a document takes an `Idempotency-Key`. The `pep`
 * check, when done, goes through the [ScreeningProvider] (manual today: the member who ticks it answers for it).
 */
class AmlPartsService(
    private val core: RecordCore,
    private val commands: RecordCommandService,
    private val policy: ReviewPolicy,
    private val screening: ScreeningProvider,
    private val json: ObjectMapper,
) {
    fun setAnswers(
        target: ChangeTarget,
        answers: ObjectNode,
    ): RecordView = commands.change(target) { opened -> opened.data.deepCopy().set(AmlFileKind.ANSWERS, answers) }

    /** Records one check; `partner` is ticked by approval only, and the register extract must be recent enough `[verify]`. */
    fun setCheck(
        target: ChangeTarget,
        key: String,
        result: CheckResult,
    ): RecordView {
        if (key !in AmlChecks.ALL) throw ValidationFailedException(KEY, "invalid")
        if (key == AmlChecks.PARTNER) throw ValidationFailedException(KEY, "not_allowed")
        val today = LocalDate.ofInstant(core.clock.instant(), AmlFileRules.ZONE)
        val evidence = result.evidenceDate
        if (evidence != null && evidence.isAfter(today)) throw ValidationFailedException(EVIDENCE_DATE, "in_future")
        if (key == AmlChecks.REG && result.done) {
            if (evidence == null) throw ValidationFailedException(EVIDENCE_DATE, "required")
            if (evidence.isBefore(today.minus(policy.extractMaxAge))) throw ExtractTooOldException()
        }
        val entry = json.createObjectNode().put(KEY, key).put(AmlFileRules.DONE, result.done)
        if (result.done) {
            entry.put(AmlFileRules.DONE_AT, core.clock.instant().toString())
            entry.put(AmlFileRules.DONE_BY, doneBy(target, key))
        }
        evidence?.let { entry.put(EVIDENCE_DATE, it.toString()) }
        result.note?.let { entry.put(NOTE, it) }
        return commands.change(target) { opened ->
            val checks = opened.data.path(AmlFileKind.CHECKS).filterNot { it.path(KEY).asText() == key }
            val ordered = (checks + listOf(entry)).sortedBy { AmlChecks.ALL.indexOf(it.path(KEY).asText()) }
            opened.data.deepCopy().set(AmlFileKind.CHECKS, json.createArrayNode().addAll(ordered))
        }
    }

    /** Who answers for a check: the caller, or for `pep` whoever the screening provider names. */
    private fun doneBy(
        target: ChangeTarget,
        key: String,
    ): String {
        if (key != AmlChecks.PEP) return target.caller.sub
        return screening.screen(ScreeningRequest(target.caller.firmId, target.id, target.caller.sub)).checkedBy
    }

    fun addOwner(
        target: ChangeTarget,
        added: AddedPart,
    ): RecordView =
        addPart(target, added) { opened ->
            val owner = added.part.deepCopy().put(ID, UUID.randomUUID().toString())
            withList(opened, AmlFileKind.OWNERS, listOf<JsonNode>(owner) + opened.data.path(AmlFileKind.OWNERS).toList())
        }

    /** Merge patch of one owner ([ownerId]; 404 when the file has no such owner). */
    fun editOwner(
        target: ChangeTarget,
        ownerId: UUID,
        patch: ObjectNode,
    ): RecordView =
        commands.change(target) { opened ->
            val owners = opened.data.path(AmlFileKind.OWNERS).toList()
            val index = owners.indexOfFirst { it.path(ID).asText() == ownerId.toString() }.takeIf { it >= 0 } ?: throw NotFoundException()
            val merged = (MergePatch.apply(owners[index] as ObjectNode, patch.deepCopy().apply { remove(ID) }) as ObjectNode)
            merged.put(ID, ownerId.toString())
            withList(opened, AmlFileKind.OWNERS, owners.toMutableList().apply { set(index, merged) })
        }

    fun removeOwner(
        target: ChangeTarget,
        ownerId: UUID,
    ): RecordView = removeFrom(target, AmlFileKind.OWNERS, ID, ownerId)

    /**
     * Adds a document reference; the same document twice is 409 `duplicate`. Only an `id_card` carries `expiresOn`
     * (400 `not_allowed` on `expiresOn` otherwise, AF33).
     */
    fun addDocument(
        target: ChangeTarget,
        added: AddedPart,
    ): RecordView {
        if (added.part.hasNonNull(EXPIRES_ON) && added.part.path(KIND).asText() != ID_CARD) {
            throw ValidationFailedException(EXPIRES_ON, "not_allowed")
        }
        return addPart(target, added) { opened ->
            val documents = opened.data.path(AmlFileKind.DOCUMENTS).toList()
            val documentId = added.part.path(DOCUMENT_ID).asText()
            if (documents.any { it.path(DOCUMENT_ID).asText() == documentId }) throw DuplicateRecordException()
            val reference = added.part.deepCopy().put(ADDED_AT, core.clock.instant().toString())
            withList(opened, AmlFileKind.DOCUMENTS, documents + listOf(reference))
        }
    }

    fun removeDocument(
        target: ChangeTarget,
        documentId: UUID,
    ): RecordView = removeFrom(target, AmlFileKind.DOCUMENTS, DOCUMENT_ID, documentId)

    /** Once per `Idempotency-Key`: a retry answers the file as it is now and adds nothing. */
    private fun addPart(
        target: ChangeTarget,
        added: AddedPart,
        update: (StoredRecord) -> ObjectNode,
    ): RecordView =
        core.transactions.inFirm(target.caller.firmId) {
            commands.idempotent(target.kind, target.caller, added.key, added.requestBody) {
                val current = commands.lockedForChange(target)
                commands.changeIn(target.kind, target.caller, current, update).id
            }
        }

    private fun removeFrom(
        target: ChangeTarget,
        field: String,
        idField: String,
        id: UUID,
    ): RecordView =
        commands.change(target) { opened ->
            val items = opened.data.path(field).toList()
            val kept = items.filterNot { it.path(idField).asText() == id.toString() }
            if (kept.size == items.size) throw NotFoundException()
            withList(opened, field, kept)
        }

    private fun withList(
        opened: StoredRecord,
        field: String,
        items: List<JsonNode>,
    ): ObjectNode = opened.data.deepCopy().set<ObjectNode>(field, json.createArrayNode().addAll(items) as ArrayNode)

    private companion object {
        const val KEY = "key"
        const val ID = "id"
        const val NOTE = "note"
        const val EVIDENCE_DATE = "evidenceDate"
        const val DOCUMENT_ID = "documentId"
        private const val EXPIRES_ON = "expiresOn"
        private const val KIND = "kind"
        private const val ID_CARD = "id_card"
        const val ADDED_AT = "addedAt"
    }
}
