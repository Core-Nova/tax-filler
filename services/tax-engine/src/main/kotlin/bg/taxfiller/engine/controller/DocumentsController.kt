package bg.taxfiller.engine.controller

import bg.taxfiller.engine.dto.RequiredDocumentsRequest
import bg.taxfiller.engine.model.EngineAccess
import bg.taxfiller.engine.rules.DocumentFields
import bg.taxfiller.engine.rules.RequiredDocuments
import bg.taxfiller.engine.rules.RulePacks
import bg.taxfiller.engine.service.DocumentService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.NoPermission
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RestController

/** Which documents a return needs, and what the fields of each mean. Stateless like the interview. */
@RestController
class DocumentsController(
    private val service: DocumentService,
    private val packs: RulePacks,
) {
    @PostMapping("/{country}/{year}/documents/required")
    @NoPermission(EngineAccess.STATELESS)
    fun required(
        @PathVariable country: String,
        @PathVariable year: Int,
        @RequestBody body: RequiredDocumentsRequest,
        @Suppress("UNUSED_PARAMETER") principal: Principal,
    ): RequiredDocuments = service.required(packs.key(country, year), body)

    @GetMapping("/{country}/{year}/documents/fields/{docType}")
    @NoPermission(EngineAccess.RULE_PACK)
    fun fields(
        @PathVariable country: String,
        @PathVariable year: Int,
        @PathVariable docType: String,
        @Suppress("UNUSED_PARAMETER") principal: Principal,
    ): DocumentFields = service.fields(packs.key(country, year), docType)
}
