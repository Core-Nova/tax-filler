package bg.taxfiller.filing.controller

import bg.taxfiller.filing.dto.CaseDocumentsResponse
import bg.taxfiller.filing.dto.ConfirmRequest
import bg.taxfiller.filing.dto.ItemsResponse
import bg.taxfiller.filing.dto.ManualRequest
import bg.taxfiller.filing.dto.PlacementRequest
import bg.taxfiller.filing.dto.PlacementResponse
import bg.taxfiller.filing.dto.ProposalResponse
import bg.taxfiller.filing.mapper.DocumentMapper
import bg.taxfiller.filing.model.CaseResources
import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.filing.model.WriteContext
import bg.taxfiller.filing.service.CaseDocumentsService
import bg.taxfiller.filing.service.DocumentConfirmationService
import bg.taxfiller.filing.service.DocumentPlacementService
import bg.taxfiller.filing.service.RequiredDocumentsService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.Scopes
import bg.taxfiller.security.authz.AuthorizedRecord
import bg.taxfiller.security.authz.DecidedInService
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ServiceCall
import bg.taxfiller.web.ProblemException
import com.fasterxml.jackson.databind.JsonNode
import jakarta.servlet.http.HttpServletRequest
import org.springframework.http.HttpStatus
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/** The documents of a case: the required list, the stored and proposed ones, a proposal, confirming it or typing values. */
@RestController
class DocumentController(
    private val documents: CaseDocumentsService,
    private val confirmations: DocumentConfirmationService,
    private val required: RequiredDocumentsService,
    private val placements: DocumentPlacementService,
) {
    /**
     * A person with `document.read` on the case, or (AF57) work-service with its own token (scope `documents:required`)
     * for a firm's client's case only: decided in [RequiredDocumentsService].
     */
    @GetMapping("/cases/{id}/documents/required")
    @DecidedInService("document.read", reason = "a person on the case, or work-service's token on a firm client's case")
    @ServiceCall(scope = Scopes.DOCUMENTS_REQUIRED, people = true)
    fun required(
        @PathVariable id: UUID,
        principal: Principal,
        request: HttpServletRequest,
    ): JsonNode = required.required(id, principal, request.bearer())

    @GetMapping("/cases/{id}/documents")
    @Requires("document.read", resource = CaseResources.CASE)
    fun documents(
        @AuthorizedRecord case: TaxCase,
        principal: Principal,
        request: HttpServletRequest,
    ): CaseDocumentsResponse = documents.documents(case, principal, request.bearer())

    @GetMapping("/cases/{id}/proposals/{documentId}")
    @Requires("document.read", resource = CaseResources.CASE)
    fun proposal(
        @AuthorizedRecord case: TaxCase,
        @PathVariable documentId: UUID,
        principal: Principal,
        request: HttpServletRequest,
    ): ProposalResponse = DocumentMapper.toResponse(documents.proposal(case, documentId, principal, request.bearer()))

    @PostMapping("/cases/{id}/proposals/{documentId}/confirm")
    @Requires("document.upload", "case.write", resource = CaseResources.CASE)
    fun confirm(
        @AuthorizedRecord case: TaxCase,
        @PathVariable documentId: UUID,
        @RequestBody body: ConfirmRequest,
        principal: Principal,
        request: HttpServletRequest,
    ): ItemsResponse = DocumentMapper.toResponse(confirmations.confirm(case, documentId, body.fields, request.writeContext(principal)))

    /** TX21: the person keeps a document where they added it, or moves it to another type; no value of the return changes. */
    @PutMapping("/cases/{id}/documents/{documentId}/placement")
    @Requires("document.upload", "case.write", resource = CaseResources.CASE)
    fun place(
        @AuthorizedRecord case: TaxCase,
        @PathVariable documentId: UUID,
        @RequestBody body: PlacementRequest,
    ): PlacementResponse = DocumentMapper.toResponse(placements.place(case, documentId, body.docType))

    @PostMapping("/cases/{id}/documents/{documentId}/manual")
    @Requires("document.upload", "case.write", resource = CaseResources.CASE)
    fun manual(
        @AuthorizedRecord case: TaxCase,
        @PathVariable documentId: UUID,
        @RequestBody body: ManualRequest,
        principal: Principal,
        request: HttpServletRequest,
    ): ItemsResponse {
        val docType =
            body.docType?.takeIf { it.isNotBlank() }
                ?: throw ProblemException(HttpStatus.BAD_REQUEST, "doc_type_required", "A document type is required")
        val entry = confirmations.manual(case, documentId, docType, body.fields, request.writeContext(principal))
        return DocumentMapper.toResponse(entry)
    }

    private fun HttpServletRequest.writeContext(principal: Principal) = WriteContext(principal, bearer(), getHeader("If-Match"))

    private fun HttpServletRequest.bearer(): String = getHeader("Authorization").substring(7).trim()
}
