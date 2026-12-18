package bg.taxfiller.filing.service

import bg.taxfiller.filing.client.EngineClient
import bg.taxfiller.filing.event.CaseEventRecorder
import bg.taxfiller.filing.event.CaseHistoryRecorder
import bg.taxfiller.filing.model.DismissReason
import bg.taxfiller.filing.model.DocumentRequest
import bg.taxfiller.filing.model.DocumentRequestLimits
import bg.taxfiller.filing.model.DocumentRequestStatus
import bg.taxfiller.filing.model.HistoryChange
import bg.taxfiller.filing.model.HistoryKind
import bg.taxfiller.filing.model.NewRequestItem
import bg.taxfiller.filing.model.RequestItemRef
import bg.taxfiller.filing.model.RequestItemStatus
import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.filing.repository.DocumentRequestRepository
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Permission
import bg.taxfiller.web.ConflictException
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.util.UUID

/**
 * Document requests of the individual accountant network (N12): an accountant acting for a client (a delegate with
 * `filing:prepare`) asks for documents by kind; the client and the delegate see the list; the client may say they will
 * not send an item (reason code); the requester may cancel; an item is received when a document of its kind is added.
 * A request is not case data: it moves no version and voids no approval. Each step by a person is in the case history.
 * A new request also announces `case.documents_requested` (ids and the item count) through the outbox, in the same
 * transaction, so notification-service can tell the client.
 */
@Service
class DocumentRequestService(
    private val access: CaseAccessService,
    private val requests: DocumentRequestRepository,
    private val engine: EngineClient,
    private val history: CaseHistoryRecorder,
    private val events: CaseEventRecorder,
    private val clock: Clock,
) {
    /** Only a delegate asks (the client does not ask themself); each kind must be one the year's rule pack knows. */
    @Transactional
    fun create(
        caseId: UUID,
        items: List<NewRequestItem>,
        principal: Principal,
        bearerToken: String,
    ): DocumentRequest {
        val case = access.authorize(caseId, principal, Permission.FILING_PREPARE)
        if (!principal.isDelegated) {
            throw ProblemException(HttpStatus.FORBIDDEN, "delegate_required", "Only an accountant acting for the client asks for documents")
        }
        val checked = validated(case, items, bearerToken)
        val actor = UUID.fromString(principal.auditActor)
        val id = requests.create(case.id, actor, checked, clock.instant())
        history.record(
            HistoryChange(case.id, HistoryKind.DOCUMENT_REQUESTED, id.toString(), actor, case.version, null, checked.map { it.docType }),
        )
        events.documentsRequested(case, id, checked.size, actor)
        return requests.find(case.id, id)!!
    }

    /** The case's requests, newest first: the client and a delegate who may read the case. */
    fun list(
        caseId: UUID,
        principal: Principal,
    ): List<DocumentRequest> {
        val case = access.authorize(caseId, principal, Permission.CASE_READ)
        return requests.forCase(case.id)
    }

    /** The client in person says they will not send one item; the request completes when nothing is left to send. */
    @Transactional
    fun dismiss(
        ref: RequestItemRef,
        reasonCode: String?,
        principal: Principal,
    ): DocumentRequest {
        val case = access.authorize(ref.caseId, principal, Permission.DOCUMENT_UPLOAD)
        if (principal.isDelegated) {
            throw ProblemException(HttpStatus.FORBIDDEN, "owner_in_person_required", "Only the client says a document will not come")
        }
        val reason =
            DismissReason.fromWire(reasonCode)
                ?: throw ProblemException(HttpStatus.BAD_REQUEST, "validation_failed", "Unknown reason", "reason")
        val request = lockedOpen(case, ref.requestId)
        val item = request.items.firstOrNull { it.id == ref.itemId } ?: throw NotFoundException("request_item_not_found")
        if (item.status != RequestItemStatus.REQUESTED || !requests.dismiss(request.id, item.id, reason, clock.instant())) {
            throw ConflictException("request_item_not_open", "This document is no longer requested")
        }
        completeIfDone(request.id)
        val actor = UUID.fromString(principal.auditActor)
        val change = mapOf("docType" to item.docType, "reason" to reason.wire)
        history.record(
            HistoryChange(
                case.id,
                HistoryKind.DOCUMENT_REQUEST_ITEM_DISMISSED,
                "${request.id}:${item.id}",
                actor,
                case.version,
                null,
                change,
            ),
        )
        return requests.find(case.id, request.id)!!
    }

    /** The delegate who asked withdraws an open request. */
    @Transactional
    fun cancel(
        caseId: UUID,
        requestId: UUID,
        principal: Principal,
    ): DocumentRequest {
        val case = access.authorize(caseId, principal, Permission.FILING_PREPARE)
        val request = lockedOpen(case, requestId)
        val actor = UUID.fromString(principal.auditActor)
        if (request.requestedBy != actor) {
            throw ProblemException(HttpStatus.FORBIDDEN, "not_requester", "Only whoever asked may cancel the request")
        }
        requests.setStatus(request.id, DocumentRequestStatus.CANCELLED, clock.instant())
        history.record(HistoryChange(case.id, HistoryKind.DOCUMENT_REQUEST_CANCELLED, request.id.toString(), actor, case.version))
        return requests.find(case.id, request.id)!!
    }

    /**
     * A document of [docType] was added to the case (scanned, confirmed or typed): the first matching open item is
     * received and its request completes when nothing is left. Called in the transaction that records the document.
     */
    @Transactional
    fun documentAdded(
        caseId: UUID,
        documentId: UUID,
        docType: String,
    ) {
        val requestId = requests.receive(caseId, docType, documentId, clock.instant()) ?: return
        completeIfDone(requestId)
    }

    private fun completeIfDone(requestId: UUID) {
        if (!requests.hasOpenItems(requestId)) requests.setStatus(requestId, DocumentRequestStatus.COMPLETE, clock.instant())
    }

    private fun lockedOpen(
        case: TaxCase,
        requestId: UUID,
    ): DocumentRequest {
        if (!requests.lock(case.id, requestId)) throw NotFoundException("request_not_found")
        val request = requests.find(case.id, requestId) ?: throw NotFoundException("request_not_found")
        if (request.status != DocumentRequestStatus.OPEN) throw ConflictException("request_not_open", "This request is closed")
        return request
    }

    /** 1 to 20 items, each a kind the engine knows for the case's year, with a note of at most 200 characters. */
    private fun validated(
        case: TaxCase,
        items: List<NewRequestItem>,
        bearerToken: String,
    ): List<NewRequestItem> {
        if (items.isEmpty() || items.size > DocumentRequestLimits.MAX_ITEMS) throw invalid("items")
        val known = mutableSetOf<String>()
        return items.mapIndexed { index, item ->
            val docType = item.docType.trim()
            if (!DocumentRequestLimits.DOC_TYPE.matches(docType)) throw invalid("items[$index].docType")
            if (docType !in known && engine.documentFields(case.jurisdiction, docType, bearerToken) == null) {
                throw ProblemException(HttpStatus.BAD_REQUEST, "unknown_document_type", "Unknown document type", "items[$index].docType")
            }
            known += docType
            val note = item.note?.trim()?.takeIf { it.isNotEmpty() }
            if (note != null && note.length > DocumentRequestLimits.NOTE_MAX) throw invalid("items[$index].note")
            NewRequestItem(docType, note)
        }
    }

    private fun invalid(field: String) = ProblemException(HttpStatus.BAD_REQUEST, "validation_failed", "Invalid document request", field)
}
