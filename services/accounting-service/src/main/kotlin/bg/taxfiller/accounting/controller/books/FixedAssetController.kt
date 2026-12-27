package bg.taxfiller.accounting.controller.books

import bg.taxfiller.accounting.controller.created
import bg.taxfiller.accounting.controller.ok
import bg.taxfiller.accounting.dto.RecordListParams
import bg.taxfiller.accounting.dto.TransitionRequest
import bg.taxfiller.accounting.dto.books.AssetPlansData
import bg.taxfiller.accounting.dto.books.FixedAssetData
import bg.taxfiller.accounting.mapper.RequestMapper
import bg.taxfiller.accounting.mapper.books.BookDtoMapper
import bg.taxfiller.accounting.mapper.books.BookReadMapper
import bg.taxfiller.accounting.model.books.FixedAsset
import bg.taxfiller.accounting.service.CreateRequest
import bg.taxfiller.accounting.service.MoveCommand
import bg.taxfiller.accounting.service.books.AssetService
import bg.taxfiller.accounting.service.books.BookRecordService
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
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PatchMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/** The fixed assets of client companies and their two plans (`/v1/books/assets`). */
@RestController
@RequestMapping("/books/assets")
class FixedAssetController(
    private val assets: BookRecordService<FixedAsset>,
    private val plans: AssetService,
    private val requests: RequestMapper,
    private val mapper: BookDtoMapper,
    private val reads: BookReadMapper,
) {
    @GetMapping
    @Requires("accounting.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun list(
        principal: Principal,
        params: RecordListParams,
    ): RecordPage<FixedAssetData> {
        val query = requests.query(params, assets.statuses)
        return requests.page(assets.list(requests.caller(principal), query), mapper::asset)
    }

    @PostMapping
    @Requires("accounting.write", resource = ResourceTypes.ACTIVE_FIRM)
    fun create(
        principal: Principal,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @RequestBody body: JsonNode,
    ): ResponseEntity<RecordEnvelope<FixedAssetData>> {
        val request = CreateRequest(requests.key(idempotencyKey), requests.text(body))
        val data = mapper.read(FixedAsset::class.java, body)
        return created(mapper.asset(assets.create(requests.caller(principal), request, mapper.entityOf(body), data)))
    }

    @GetMapping("/{id}")
    @Requires("accounting.read", resource = "fixed_asset")
    fun get(
        principal: Principal,
        @PathVariable id: UUID,
    ): ResponseEntity<RecordEnvelope<FixedAssetData>> = ok(mapper.asset(assets.get(requests.caller(principal), id)))

    /** The accounting plan and the tax plan by year, and how much of the first is in the books. */
    @GetMapping("/{id}/plan")
    @Requires("accounting.read", resource = "fixed_asset")
    fun plan(
        principal: Principal,
        @PathVariable id: UUID,
    ): AssetPlansData = reads.plans(plans.plans(requests.caller(principal), id))

    @PatchMapping("/{id}", consumes = [MergePatch.MEDIA_TYPE, "application/json"])
    @Requires("accounting.write", resource = "fixed_asset")
    fun edit(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody patch: JsonNode,
    ): ResponseEntity<RecordEnvelope<FixedAssetData>> = ok(mapper.asset(assets.edit(requests.caller(principal), id, ifMatch, patch)))

    @DeleteMapping("/{id}")
    @Requires("accounting.write", resource = "fixed_asset")
    fun delete(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<Void> {
        assets.delete(requests.caller(principal), id, ifMatch)
        return ResponseEntity.noContent().build()
    }

    @PostMapping("/{id}/transitions")
    @Requires("accounting.write", resource = "fixed_asset")
    fun move(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: TransitionRequest,
    ): ResponseEntity<RecordEnvelope<FixedAssetData>> {
        val command = MoveCommand(body.to!!, body.input.orEmpty(), ifMatch)
        return ok(mapper.asset(assets.move(requests.caller(principal), id, command)))
    }

    @GetMapping("/{id}/history")
    @Requires("accounting.read", resource = "fixed_asset")
    fun history(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestParam(required = false) limit: Int?,
        @RequestParam(required = false) cursor: String?,
    ): HistoryPage = assets.history(requests.caller(principal), id, requests.limit(limit), cursor)
}
