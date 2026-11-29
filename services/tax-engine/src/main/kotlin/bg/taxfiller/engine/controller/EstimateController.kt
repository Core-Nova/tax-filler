package bg.taxfiller.engine.controller

import bg.taxfiller.engine.dto.EstimateResponse
import bg.taxfiller.engine.model.EngineAccess
import bg.taxfiller.engine.model.EstimateInput
import bg.taxfiller.engine.service.EstimateService
import bg.taxfiller.security.authz.NoPermission
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RestController

/**
 * The one call that needs no token: `/v1/estimate` is listed in `taxfiller.security.public-paths`. It has no
 * case, no principal and no storage; the BFF rate-limits it for anonymous visitors.
 */
@RestController
class EstimateController(
    private val service: EstimateService,
) {
    @PostMapping("/v1/estimate")
    @NoPermission(EngineAccess.ANONYMOUS)
    fun estimate(
        @RequestBody body: EstimateInput,
    ): EstimateResponse = service.estimate(body)
}
