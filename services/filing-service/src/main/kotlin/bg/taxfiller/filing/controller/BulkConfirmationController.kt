package bg.taxfiller.filing.controller

import bg.taxfiller.filing.dto.ConfirmManyRequest
import bg.taxfiller.filing.dto.ConfirmManyResponse
import bg.taxfiller.filing.mapper.DocumentMapper
import bg.taxfiller.filing.model.CaseResources
import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.filing.model.WriteContext
import bg.taxfiller.filing.service.BulkConfirmationService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.AuthorizedRecord
import bg.taxfiller.security.authz.Requires
import jakarta.servlet.http.HttpServletRequest
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RestController

/** K19 (flag `documents.broker_csv`): confirm the pending proposals of many documents (an imported trade list) at once. */
@RestController
class BulkConfirmationController(
    private val service: BulkConfirmationService,
) {
    @PostMapping("/cases/{id}/proposals/confirm-many")
    @Requires("document.upload", "case.write", resource = CaseResources.CASE)
    fun confirmMany(
        @AuthorizedRecord case: TaxCase,
        @RequestBody body: ConfirmManyRequest,
        principal: Principal,
        request: HttpServletRequest,
    ): ConfirmManyResponse {
        val write = WriteContext(principal, request.getHeader("Authorization").substring(BEARER).trim(), request.getHeader("If-Match"))
        return DocumentMapper.toResponse(service.confirmMany(case, body.documentIds.orEmpty(), write))
    }

    private companion object {
        const val BEARER = 7
    }
}
