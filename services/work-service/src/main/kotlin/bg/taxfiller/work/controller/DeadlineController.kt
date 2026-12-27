package bg.taxfiller.work.controller

import bg.taxfiller.records.HistoryPage
import bg.taxfiller.records.MergePatch
import bg.taxfiller.records.RecordEnvelope
import bg.taxfiller.records.RecordPage
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import bg.taxfiller.work.dto.ConditionalDeadline
import bg.taxfiller.work.dto.ConditionalDeadlineCondition
import bg.taxfiller.work.dto.ConditionalDeadlinePeriod
import bg.taxfiller.work.dto.DeadlineData
import bg.taxfiller.work.dto.DeadlineDecisionInput
import bg.taxfiller.work.dto.DeadlineListParams
import bg.taxfiller.work.dto.GenerateResult
import bg.taxfiller.work.dto.TransitionRequest
import bg.taxfiller.work.mapper.PageParams
import bg.taxfiller.work.model.DeadlineKind
import bg.taxfiller.work.model.RecordFilters
import bg.taxfiller.work.service.DeadlineDecision
import bg.taxfiller.work.service.DeadlineGenerator
import bg.taxfiller.work.service.DeadlineRiskView
import bg.taxfiller.work.service.PossibleDeadline
import com.fasterxml.jackson.databind.JsonNode
import jakarta.servlet.http.HttpServletRequest
import jakarta.validation.Valid
import org.springframework.http.HttpHeaders
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PatchMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/** Deadlines (`/v1/deadlines`): the record pattern with `job.read` / `job.write`, and generation from rule packs. */
@RestController
@RequestMapping("/deadlines")
class DeadlineController(
    private val records: RecordEndpoints,
    private val generator: DeadlineGenerator,
    private val risk: DeadlineRiskView,
) {
    @GetMapping
    @Requires("job.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun list(
        principal: Principal,
        params: DeadlineListParams,
    ): RecordPage<DeadlineData> {
        val caller = records.mapper.caller(principal)
        risk.checkSort(caller, params.sort)
        val filters =
            RecordFilters(client = params.client, entity = params.entity, dueFrom = params.from?.toString(), dueTo = params.to?.toString())
        val query = records.mapper.query(params.status, filters, PageParams(params.q, params.sort, params.limit, params.cursor))
        return risk.page(caller, records.list(DeadlineKind, principal, query, DeadlineData::class.java))
    }

    @PostMapping
    @Requires("job.write", resource = ResourceTypes.ACTIVE_FIRM)
    fun create(
        principal: Principal,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @Valid @RequestBody body: DeadlineData,
    ): ResponseEntity<RecordEnvelope<DeadlineData>> = records.create(DeadlineKind, principal, idempotencyKey, body)

    @GetMapping("/{id}")
    @Requires("job.read", resource = "deadline")
    fun get(
        principal: Principal,
        @PathVariable id: UUID,
    ): ResponseEntity<RecordEnvelope<DeadlineData>> =
        records.get(Target(DeadlineKind, principal, id), DeadlineData::class.java).let { response ->
            ResponseEntity.status(response.statusCode).headers(response.headers).body(response.body?.let(risk::one))
        }

    @PatchMapping("/{id}", consumes = [MergePatch.MEDIA_TYPE, "application/json"])
    @Requires("job.write", resource = "deadline")
    fun edit(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody patch: JsonNode,
    ): ResponseEntity<RecordEnvelope<DeadlineData>> =
        records.edit(Target(DeadlineKind, principal, id), ifMatch, patch, DeadlineData::class.java)

    @DeleteMapping("/{id}")
    @Requires("job.write", resource = "deadline")
    fun delete(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<Void> = records.delete(Target(DeadlineKind, principal, id), ifMatch)

    @PostMapping("/{id}/transitions")
    @Requires("job.write", resource = "deadline")
    fun move(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: TransitionRequest,
    ): ResponseEntity<RecordEnvelope<DeadlineData>> =
        records.move(Target(DeadlineKind, principal, id), ifMatch, body, DeadlineData::class.java)

    @GetMapping("/{id}/history")
    @Requires("job.read", resource = "deadline")
    fun history(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestParam(required = false) limit: Int?,
        @RequestParam(required = false) cursor: String?,
    ): HistoryPage = records.history(Target(DeadlineKind, principal, id), limit, cursor)

    /** The caller's token goes on to tax-engine with the request for the rule pack's deadlines. */
    @PostMapping("/generate")
    @Requires("firm.manage", resource = ResourceTypes.ACTIVE_FIRM)
    fun generate(
        principal: Principal,
        @RequestParam year: Int,
        request: HttpServletRequest,
    ): GenerateResult {
        val token = request.getHeader(HttpHeaders.AUTHORIZATION)?.removePrefix(BEARER)
        val result = generator.generate(records.mapper.caller(principal), year, token)
        return GenerateResult(year, result.created, result.existing, result.conditional.map(::conditionalOf))
    }

    /** Keeps or takes back that an open deadline does not apply to a company or person in a year (TX31). */
    @PutMapping("/decisions")
    @Requires("firm.manage", resource = ResourceTypes.ACTIVE_FIRM)
    fun decide(
        principal: Principal,
        @Valid @RequestBody body: DeadlineDecisionInput,
    ): ResponseEntity<Void> {
        // the four fields are required: a body without one is refused before this line
        val decision = DeadlineDecision(body.entityId!!, body.ruleKey!!, body.year!!, body.notApplicable!!)
        generator.decide(records.mapper.caller(principal), decision)
        return ResponseEntity.noContent().build()
    }

    private fun conditionalOf(d: PossibleDeadline): ConditionalDeadline =
        ConditionalDeadline(
            entityId = d.entityId,
            clientId = d.clientId,
            ruleKey = d.ruleKey,
            conditions = d.conditions.map { ConditionalDeadlineCondition(it.fact, it.op, it.value) },
            optional = d.optional,
            once = d.once,
            periods = d.periods.map { ConditionalDeadlinePeriod(it.period, it.due) },
            notApplicable = d.notApplicable,
        )

    private companion object {
        const val BEARER = "Bearer "
    }
}
