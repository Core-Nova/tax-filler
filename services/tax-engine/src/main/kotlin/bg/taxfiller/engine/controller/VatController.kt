package bg.taxfiller.engine.controller

import bg.taxfiller.engine.dto.VatFilesResponse
import bg.taxfiller.engine.dto.VatLayoutResponse
import bg.taxfiller.engine.dto.VatProposalResponse
import bg.taxfiller.engine.dto.VatReadResponse
import bg.taxfiller.engine.dto.VatReturnResponse
import bg.taxfiller.engine.model.EngineAccess
import bg.taxfiller.engine.model.VatPostingRequest
import bg.taxfiller.engine.model.VatReadRequest
import bg.taxfiller.engine.model.VatReturnInput
import bg.taxfiller.engine.rules.RulePacks
import bg.taxfiller.engine.service.VatService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.NoPermission
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RestController

/**
 * VAT of one month (TX10): layout, return, files, reading files and posting proposals. Stateless as every computation here: the
 * caller sends the month it is allowed to see, nothing is stored, so there is no ownership to check. 404 `vat_not_defined`
 * for a pack without `vat.yaml`. The caller (accounting-service) holds the feature flag.
 */
@RestController
class VatController(
    private val service: VatService,
    private val packs: RulePacks,
) {
    @GetMapping("/{country}/{year}/vat/layout")
    @NoPermission(EngineAccess.RULE_PACK)
    fun layout(
        @PathVariable country: String,
        @PathVariable year: Int,
        @Suppress("UNUSED_PARAMETER") principal: Principal,
    ): VatLayoutResponse = service.layout(packs.key(country, year))

    @PostMapping("/{country}/{year}/vat/returns/compute")
    @NoPermission(EngineAccess.STATELESS)
    fun compute(
        @PathVariable country: String,
        @PathVariable year: Int,
        @RequestBody body: VatReturnInput,
        @Suppress("UNUSED_PARAMETER") principal: Principal,
    ): VatReturnResponse = service.compute(packs.key(country, year), body)

    @PostMapping("/{country}/{year}/vat/returns/files")
    @NoPermission(EngineAccess.STATELESS)
    fun files(
        @PathVariable country: String,
        @PathVariable year: Int,
        @RequestBody body: VatReturnInput,
        @Suppress("UNUSED_PARAMETER") principal: Principal,
    ): VatFilesResponse = service.files(packs.key(country, year), body)

    @PostMapping("/{country}/{year}/vat/files/read")
    @NoPermission(EngineAccess.STATELESS)
    fun read(
        @PathVariable country: String,
        @PathVariable year: Int,
        @RequestBody body: VatReadRequest,
        @Suppress("UNUSED_PARAMETER") principal: Principal,
    ): VatReadResponse = service.read(packs.key(country, year), body)

    @PostMapping("/{country}/{year}/vat/postings/propose")
    @NoPermission(EngineAccess.STATELESS)
    fun propose(
        @PathVariable country: String,
        @PathVariable year: Int,
        @RequestBody body: VatPostingRequest,
        @Suppress("UNUSED_PARAMETER") principal: Principal,
    ): VatProposalResponse = service.propose(packs.key(country, year), body)
}
