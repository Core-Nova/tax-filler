package bg.taxfiller.practice.controller

import bg.taxfiller.practice.dto.CatalogueServiceDetail
import bg.taxfiller.practice.dto.ServiceCatalogueDto
import bg.taxfiller.practice.dto.ServiceSeedRequest
import bg.taxfiller.practice.dto.ServiceSeedResult
import bg.taxfiller.practice.dto.ServiceSuggestions
import bg.taxfiller.practice.mapper.ServiceCatalogueMapper
import bg.taxfiller.practice.service.ServiceCatalogueLibrary
import bg.taxfiller.practice.service.ServiceSuggestionService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import jakarta.validation.Valid
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/** The ready-made services a firm may add to its own catalogue, and what a client could need (TX04, `firm.service_catalogue`). */
@RestController
class ServiceCatalogueController(
    private val records: RecordEndpoints,
    private val library: ServiceCatalogueLibrary,
    private val suggestions: ServiceSuggestionService,
    private val mapper: ServiceCatalogueMapper,
) {
    @GetMapping("/service-catalogue")
    @Requires("client.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun list(
        principal: Principal,
        @RequestParam(required = false) group: String?,
        @RequestParam(required = false) q: String?,
    ): ServiceCatalogueDto = mapper.list(library.list(records.mapper.caller(principal), group, q))

    @GetMapping("/service-catalogue/{key}")
    @Requires("client.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun get(
        principal: Principal,
        @PathVariable key: String,
    ): CatalogueServiceDetail = mapper.detail(library.catalogue(), library.get(records.mapper.caller(principal), key))

    @PostMapping("/services/seed")
    @Requires("firm.manage", resource = ResourceTypes.ACTIVE_FIRM)
    fun seed(
        principal: Principal,
        @Valid @RequestBody body: ServiceSeedRequest,
    ): ResponseEntity<ServiceSeedResult> {
        val language = body.language ?: ServiceCatalogueLibrary.BULGARIAN
        val made = library.seed(records.mapper.caller(principal), body.keys.orEmpty(), language)
        return ResponseEntity.status(HttpStatus.CREATED).body(mapper.seeded(made))
    }

    @GetMapping("/clients/{id}/service-suggestions")
    @Requires("client.read", resource = "client")
    fun suggest(
        principal: Principal,
        @PathVariable id: UUID,
    ): ServiceSuggestions = mapper.suggestions(id, suggestions.of(records.mapper.caller(principal), id))
}
