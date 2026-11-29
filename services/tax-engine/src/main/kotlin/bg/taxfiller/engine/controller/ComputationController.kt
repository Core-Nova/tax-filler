package bg.taxfiller.engine.controller

import bg.taxfiller.engine.dto.MissingResponse
import bg.taxfiller.engine.dto.ValidationResponse
import bg.taxfiller.engine.model.CaseInput
import bg.taxfiller.engine.model.Computation
import bg.taxfiller.engine.model.EngineAccess
import bg.taxfiller.engine.service.ComputationService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.NoPermission
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RestController

/**
 * Stateless like the interview: every call carries the case it needs. A valid token is required,
 * but nothing here reads or stores anyone's data, so there is no ownership to check. `explain` is
 * the `steps` inside the computation.
 */
@RestController
class ComputationController(
    private val service: ComputationService,
) {
    @PostMapping("/v1/{year}/compute")
    @NoPermission(EngineAccess.STATELESS)
    fun compute(
        @PathVariable year: Int,
        @RequestBody body: CaseInput,
        @Suppress("UNUSED_PARAMETER") principal: Principal,
    ): Computation = service.compute(year, body)

    @PostMapping("/v1/{year}/validate")
    @NoPermission(EngineAccess.STATELESS)
    fun validate(
        @PathVariable year: Int,
        @RequestBody body: CaseInput,
        @Suppress("UNUSED_PARAMETER") principal: Principal,
    ): ValidationResponse = service.validate(year, body)

    @PostMapping("/v1/{year}/missing")
    @NoPermission(EngineAccess.STATELESS)
    fun missing(
        @PathVariable year: Int,
        @RequestBody body: CaseInput,
        @Suppress("UNUSED_PARAMETER") principal: Principal,
    ): MissingResponse = service.missing(year, body)
}
