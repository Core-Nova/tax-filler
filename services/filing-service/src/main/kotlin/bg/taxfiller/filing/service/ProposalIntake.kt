package bg.taxfiller.filing.service

import bg.taxfiller.filing.event.DocumentArrivals
import bg.taxfiller.filing.event.DocumentReminders
import bg.taxfiller.filing.model.ScannedDocument
import bg.taxfiller.filing.repository.CaseRepository
import bg.taxfiller.filing.repository.ProposalRepository
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Instant
import java.util.UUID

/**
 * Turns `document.extracted` and `document.failed` events into proposals. An event is accepted only
 * for a case that exists, whose taxpayer is the event's owner and whose year matches; anything else is
 * dropped with a warning that names no values. Never throws for a bad event (retrying cannot help);
 * a database error does propagate, so the message is delivered again.
 */
@Service
class ProposalIntake(
    private val cases: CaseRepository,
    private val proposals: ProposalRepository,
    private val json: ObjectMapper,
    private val reminders: DocumentReminders,
    private val arrivals: DocumentArrivals,
) {
    private val log = LoggerFactory.getLogger(ProposalIntake::class.java)

    @Transactional
    fun handle(
        subject: String,
        data: ByteArray,
        readAt: Instant? = null,
    ) {
        val body =
            try {
                json.readTree(data)
            } catch (_: Exception) {
                return drop("malformed_json")
            }
        val documentId = uuid(body["documentId"]) ?: return drop("bad_document_id")
        val caseId = uuid(body["caseId"]) ?: return drop("bad_case_id", documentId)
        val owner = uuid(body["ownerId"]) ?: return drop("bad_owner_id", documentId)
        val case = cases.find(caseId) ?: return drop("case_not_found", documentId)
        if (case.taxpayerId != owner) return drop("owner_mismatch", documentId)
        if (body["taxYear"]?.asInt() != case.taxYear) return drop("tax_year_mismatch", documentId)

        when (subject) {
            SUBJECT_EXTRACTED -> {
                val docType = body["docType"]?.takeIf { it.isTextual }?.asText() ?: return drop("no_doc_type", documentId)
                val fields = body["fields"]?.takeIf { it.isArray } ?: return drop("no_fields", documentId)
                proposals.savePending(
                    ScannedDocument(documentId, caseId, docType, fields, body["templateSetVersion"]?.asText(), readAt),
                    warningsFor(fields, case.taxYear),
                )
                reminders.waiting(caseId, case.taxpayerId, documentId)
                arrivals.added(caseId, documentId, docType)
            }
            SUBJECT_FAILED -> proposals.saveFailed(documentId, caseId, body["reason"]?.asText()?.take(64) ?: "failed", readAt)
            else -> drop("unknown_subject", documentId)
        }
    }

    /** A scanned year that differs from the case's year is kept as a proposal but flagged. */
    private fun warningsFor(
        fields: JsonNode,
        caseYear: Int,
    ) = json.createArrayNode().also { out ->
        val documentYear =
            fields
                .firstOrNull { it["key"]?.asText() == YEAR_FIELD }
                ?.get("value")
                ?.let { v ->
                    if (v.isIntegralNumber) {
                        v.asInt()
                    } else {
                        v
                            .takeIf { it.isTextual }
                            ?.asText()
                            ?.trim()
                            ?.toIntOrNull()
                    }
                }
        if (documentYear != null && documentYear != caseYear) {
            out
                .addObject()
                .put("code", "year_mismatch")
                .put("documentYear", documentYear)
                .put("caseYear", caseYear)
        }
    }

    private fun uuid(node: JsonNode?): UUID? =
        node?.takeIf { it.isTextual }?.asText()?.let { runCatching { UUID.fromString(it) }.getOrNull() }

    private fun drop(
        reason: String,
        documentId: UUID? = null,
    ) {
        log.warn("dropped document event: reason={} documentId={}", reason, documentId)
    }

    companion object {
        const val SUBJECT_EXTRACTED = "document.extracted"
        const val SUBJECT_FAILED = "document.failed"

        /** Every scanner template that reads a year (sb_45_1, sb_45_5) calls the field this. */
        const val YEAR_FIELD = "tax_year"
    }
}
