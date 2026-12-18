package bg.taxfiller.filing.controller

import bg.taxfiller.filing.dto.CaseDocumentsResponse
import bg.taxfiller.filing.dto.ConfirmRequest
import bg.taxfiller.filing.dto.ItemsResponse
import bg.taxfiller.filing.dto.ManualRequest
import bg.taxfiller.filing.dto.ProposalResponse
import bg.taxfiller.filing.mapper.DocumentMapper
import bg.taxfiller.filing.model.CaseResources
import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.filing.model.WriteContext
import bg.taxfiller.filing.service.CaseDocumentsService
import bg.taxfiller.filing.service.DocumentConfirmationService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.AuthorizedRecord
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.web.ProblemException
import com.fasterxml.jackson.databind.JsonNode
import jakarta.servlet.http.HttpServletRequest
import org.springframework.http.HttpStatus
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/** The documents of a case: the required list, the stored and proposed ones, a proposal, confirming it or typing values. */
@RestController
class DocumentController(
    private val documents: CaseDocumentsService,
    private val confirmations: DocumentConfirmationService,
) {
    @GetMapping("/cases/{id}/documents/required")
    @Requires("document.read", resource = CaseResources.CASE)
    fun required(
        @AuthorizedRecord case: TaxCase,
        request: HttpServletRequest,
    ): JsonNode = documents.required(case, request.bearer())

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
