package bg.taxfiller.compliance.service

import bg.taxfiller.compliance.event.ComplianceEventRecorder
import bg.taxfiller.compliance.repository.EvidenceReferences
import bg.taxfiller.messaging.EvidenceAnswer
import bg.taxfiller.messaging.EvidenceUnconfirmed

/**
 * Answers document-service's question whether an AML file of the firm references the firm files it holds
 * provisionally: a file is marked before its reference is added, and the reference may have been refused or never sent.
 * Reads only. A repeated question is answered again, which changes nothing there.
 */
class EvidenceChecks(
    private val references: EvidenceReferences,
    private val events: ComplianceEventRecorder,
    private val transactions: FirmTransactions,
) {
    fun answer(question: EvidenceUnconfirmed) {
        if (question.items.isEmpty()) return
        transactions.inFirm(question.firmId) {
            val referenced = references.referenced(question.firmId, question.items.map { it.documentId }.toSet())
            val answers = question.items.map { EvidenceAnswer(it.documentId, it.markedAt, it.documentId in referenced) }
            events.evidenceChecked(question.firmId, answers)
        }
    }
}
