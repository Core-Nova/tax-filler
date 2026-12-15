package bg.taxfiller.filing.controller

import bg.taxfiller.filing.dto.CreateDocumentRequestBody
import bg.taxfiller.filing.dto.DismissItemBody
import bg.taxfiller.filing.dto.DocumentRequestDto
import bg.taxfiller.filing.dto.DocumentRequestListDto
import bg.taxfiller.filing.mapper.DocumentRequestMapper
import bg.taxfiller.filing.model.CaseResources
import bg.taxfiller.filing.model.RequestItemRef
import bg.taxfiller.filing.service.DocumentRequestService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.springframework.http.HttpStatus
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/** Documents an accountant acting for the client asks for (N12): ask, list, the client's "I don't have it", cancel. */
@RestController
class DocumentRequestController(
    private val service: DocumentRequestService,
) {
    @PostMapping("/cases/{id}/document-requests")
    @Requires("filing.prepare", resource = CaseResources.CASE)
    @ResponseStatus(HttpStatus.CREATED)
    fun create(
        @PathVariable id: UUID,
        @RequestBody body: CreateDocumentRequestBody,
        principal: Principal,
        request: HttpServletRequest,
    ): DocumentRequestDto {
        val bearer = request.getHeader("Authorization").substring(7).trim()
        return DocumentRequestMapper.toDto(service.create(id, DocumentRequestMapper.items(body), principal, bearer))
    }

    @GetMapping("/cases/{id}/document-requests")
    @Requires("case.read", resource = CaseResources.CASE)
    fun list(
        @PathVariable id: UUID,
        principal: Principal,
        response: HttpServletResponse,
    ): DocumentRequestListDto {
        response.setHeader("Cache-Control", "no-store")
        return DocumentRequestListDto(service.list(id, principal).map(DocumentRequestMapper::toDto))
    }

    @PostMapping("/cases/{id}/document-requests/{requestId}/items/{itemId}/dismiss")
    @Requires("document.upload", resource = CaseResources.CASE)
    fun dismiss(
        @PathVariable id: UUID,
        @PathVariable requestId: UUID,
        @PathVariable itemId: UUID,
        @RequestBody body: DismissItemBody,
        principal: Principal,
    ): DocumentRequestDto = DocumentRequestMapper.toDto(service.dismiss(RequestItemRef(id, requestId, itemId), body.reason, principal))

    @PostMapping("/cases/{id}/document-requests/{requestId}/cancel")
    @Requires("filing.prepare", resource = CaseResources.CASE)
    fun cancel(
        @PathVariable id: UUID,
        @PathVariable requestId: UUID,
        principal: Principal,
    ): DocumentRequestDto = DocumentRequestMapper.toDto(service.cancel(id, requestId, principal))
}
