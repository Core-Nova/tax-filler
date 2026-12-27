package bg.taxfiller.accounting.controller.profile

import bg.taxfiller.accounting.controller.created
import bg.taxfiller.accounting.controller.ok
import bg.taxfiller.accounting.dto.ErasureRequest
import bg.taxfiller.accounting.dto.RecordListParams
import bg.taxfiller.accounting.dto.TransitionRequest
import bg.taxfiller.accounting.dto.profile.AccountingProfileCreate
import bg.taxfiller.accounting.dto.profile.AccountingProfileData
import bg.taxfiller.accounting.mapper.RequestMapper
import bg.taxfiller.accounting.mapper.profile.ProfileDtoMapper
import bg.taxfiller.accounting.model.ErasureResult
import bg.taxfiller.accounting.model.profile.ProfileOnDay
import bg.taxfiller.accounting.model.profile.ProfileStatus
import bg.taxfiller.accounting.service.CreateRequest
import bg.taxfiller.accounting.service.MoveCommand
import bg.taxfiller.accounting.service.profile.ErasureService
import bg.taxfiller.accounting.service.profile.ProfileService
import bg.taxfiller.records.HistoryPage
import bg.taxfiller.records.MergePatch
import bg.taxfiller.records.RecordEnvelope
import bg.taxfiller.records.RecordPage
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import com.fasterxml.jackson.databind.JsonNode
import jakarta.validation.Valid
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PatchMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.time.LocalDate
import java.util.UUID

/** Accounting profiles (`/v1/accounting-profiles`): one per client entity, its facts with their history by date. */
@RestController
@RequestMapping("/accounting-profiles")
class AccountingProfileController(
    private val profiles: ProfileService,
    private val erasure: ErasureService,
    private val requests: RequestMapper,
    private val mapper: ProfileDtoMapper,
) {
    @GetMapping
    @Requires("accounting.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun list(
        principal: Principal,
        params: RecordListParams,
    ): RecordPage<AccountingProfileData> {
        val query = requests.query(params, ProfileStatus.MACHINE.statuses)
        return requests.page(profiles.list(requests.caller(principal), query), mapper::envelope)
    }

    @PostMapping
    @Requires("accounting.write", resource = ResourceTypes.ACTIVE_FIRM)
    fun create(
        principal: Principal,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @Valid @RequestBody body: AccountingProfileCreate,
    ): ResponseEntity<RecordEnvelope<AccountingProfileData>> {
        val request = CreateRequest(requests.key(idempotencyKey), requests.text(body))
        return created(mapper.envelope(profiles.create(requests.caller(principal), request, body.entityId!!, mapper.data(body))))
    }

    @GetMapping("/{id}")
    @Requires("accounting.read", resource = "accounting_profile")
    fun get(
        principal: Principal,
        @PathVariable id: UUID,
    ): ResponseEntity<RecordEnvelope<AccountingProfileData>> = ok(mapper.envelope(profiles.get(requests.caller(principal), id)))

    @PatchMapping("/{id}", consumes = [MergePatch.MEDIA_TYPE, "application/json"])
    @Requires("accounting.write", resource = "accounting_profile")
    fun edit(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody patch: JsonNode,
    ): ResponseEntity<RecordEnvelope<AccountingProfileData>> =
        ok(mapper.envelope(profiles.edit(requests.caller(principal), id, ifMatch, patch)))

    @PostMapping("/{id}/transitions")
    @Requires("accounting.write", resource = "accounting_profile")
    fun move(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: TransitionRequest,
    ): ResponseEntity<RecordEnvelope<AccountingProfileData>> {
        val command = MoveCommand(body.to!!, body.input.orEmpty(), ifMatch)
        return ok(mapper.envelope(profiles.move(requests.caller(principal), id, command)))
    }

    @GetMapping("/{id}/history")
    @Requires("accounting.read", resource = "accounting_profile")
    fun history(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestParam(required = false) limit: Int?,
        @RequestParam(required = false) cursor: String?,
    ): HistoryPage = profiles.history(requests.caller(principal), id, requests.limit(limit), cursor)

    /** What the profile says on one day: the registration, settings, branches and representative that hold then. */
    @GetMapping("/{id}/on")
    @Requires("accounting.read", resource = "accounting_profile")
    fun onDay(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestParam date: LocalDate,
    ): ProfileOnDay = profiles.onDay(requests.caller(principal), id, date)

    /** Erases the entity's bookkeeping after its retention; a dry run unless the body says `dryRun: false`. */
    @PostMapping("/{id}/erasure")
    @Requires("client.offboard", resource = "accounting_profile")
    fun erase(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestBody body: ErasureRequest,
    ): ErasureResult = erasure.erase(requests.caller(principal), id, body.dryRun)
}
