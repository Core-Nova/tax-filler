package bg.taxfiller.filing.controller

import bg.taxfiller.filing.CaseResponse
import bg.taxfiller.filing.dto.DocumentValuesResponse
import bg.taxfiller.filing.service.DocumentEntryService
import bg.taxfiller.security.Principal
import com.fasterxml.jackson.databind.JsonNode
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/** One document of a case: its field definitions, its stored values, and removing it (employers, properties, donations). */
@RestController
class DocumentEntryController(
    private val service: DocumentEntryService,
) {
    @GetMapping("/cases/{id}/documents/fields/{docType}")
    fun fields(
        @PathVariable id: UUID,
        @PathVariable docType: String,
        principal: Principal,
        request: HttpServletRequest,
    ): JsonNode = service.fields(id, docType, principal, request.bearer())

    @GetMapping("/cases/{id}/documents/{documentId}/values")
    fun values(
        @PathVariable id: UUID,
        @PathVariable documentId: UUID,
        principal: Principal,
        response: HttpServletResponse,
    ): DocumentValuesResponse {
        response.setHeader("Cache-Control", "no-store")
        return service.values(id, documentId, principal)
    }

    @DeleteMapping("/cases/{id}/documents/{documentId}")
    fun remove(
        @PathVariable id: UUID,
        @PathVariable documentId: UUID,
        @RequestHeader(name = "If-Match", required = false) ifMatch: String?,
        principal: Principal,
    ): CaseResponse {
        val case = service.remove(id, documentId, ifMatch?.trim('"')?.toIntOrNull(), principal)
        return CaseResponse(case.id, case.taxYear, case.currency.name, case.status, case.version, case.outcome)
    }

    private fun HttpServletRequest.bearer(): String = getHeader("Authorization").substring(7).trim()
}
