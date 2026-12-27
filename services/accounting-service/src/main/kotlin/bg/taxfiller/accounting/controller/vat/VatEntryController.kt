package bg.taxfiller.accounting.controller.vat

import bg.taxfiller.accounting.controller.created
import bg.taxfiller.accounting.controller.ok
import bg.taxfiller.accounting.dto.TransitionRequest
import bg.taxfiller.accounting.dto.vat.VatEntryCreate
import bg.taxfiller.accounting.dto.vat.VatEntryData
import bg.taxfiller.accounting.dto.vat.VatEntryListParams
import bg.taxfiller.accounting.mapper.RequestMapper
import bg.taxfiller.accounting.mapper.vat.VatDtoMapper
import bg.taxfiller.accounting.model.ListQuery
import bg.taxfiller.accounting.model.ValidationFailedException
import bg.taxfiller.accounting.model.vat.EntryQuery
import bg.taxfiller.accounting.model.vat.EntrySource
import bg.taxfiller.accounting.model.vat.EntryStatus
import bg.taxfiller.accounting.model.vat.Ledger
import bg.taxfiller.accounting.service.CreateRequest
import bg.taxfiller.accounting.service.MoveCommand
import bg.taxfiller.accounting.service.vat.EntryService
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

/** Ledger entries (`/v1/vat/entries`): one per document, changed only while their month is open. */
@RestController
@RequestMapping("/vat/entries")
class VatEntryController(
    private val entries: EntryService,
    private val requests: RequestMapper,
    private val mapper: VatDtoMapper,
) {
    @GetMapping
    @Requires("accounting.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun list(
        principal: Principal,
        params: VatEntryListParams,
    ): RecordPage<VatEntryData> = requests.page(entries.list(requests.caller(principal), query(params)), mapper::entry)

    @PostMapping
    @Requires("accounting.write", resource = ResourceTypes.ACTIVE_FIRM)
    fun create(
        principal: Principal,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @Valid @RequestBody body: VatEntryCreate,
    ): ResponseEntity<RecordEnvelope<VatEntryData>> {
        val request = CreateRequest(requests.key(idempotencyKey), requests.text(body))
        val caller = requests.caller(principal)
        return created(mapper.entry(entries.create(caller, request, body.periodId!!, mapper.fields(body), mapper.document(body))))
    }

    @GetMapping("/{id}")
    @Requires("accounting.read", resource = "vat_entry")
    fun get(
        principal: Principal,
        @PathVariable id: UUID,
    ): ResponseEntity<RecordEnvelope<VatEntryData>> = ok(mapper.entry(entries.get(requests.caller(principal), id)))

    @PatchMapping("/{id}", consumes = [MergePatch.MEDIA_TYPE, "application/json"])
    @Requires("accounting.write", resource = "vat_entry")
    fun edit(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody patch: JsonNode,
    ): ResponseEntity<RecordEnvelope<VatEntryData>> = ok(mapper.entry(entries.edit(requests.caller(principal), id, ifMatch, patch)))

    @DeleteMapping("/{id}")
    @Requires("accounting.write", resource = "vat_entry")
    fun delete(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<Void> {
        entries.delete(requests.caller(principal), id, ifMatch)
        return ResponseEntity.noContent().build()
    }

    @PostMapping("/{id}/transitions")
    @Requires("accounting.write", resource = "vat_entry")
    fun move(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: TransitionRequest,
    ): ResponseEntity<RecordEnvelope<VatEntryData>> {
        val command = MoveCommand(body.to!!, body.input.orEmpty(), ifMatch)
        return ok(mapper.entry(entries.move(requests.caller(principal), id, command)))
    }

    @GetMapping("/{id}/history")
    @Requires("accounting.read", resource = "vat_entry")
    fun history(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestParam(required = false) limit: Int?,
        @RequestParam(required = false) cursor: String?,
    ): HistoryPage = entries.history(requests.caller(principal), id, requests.limit(limit), cursor)

    private fun query(params: VatEntryListParams): EntryQuery {
        val common =
            ListQuery(
                params.client,
                params.entity,
                requests.status(params.status, EntryStatus.MACHINE.statuses),
                requests.limit(params.limit, ListQuery.MAX_ENTRY_LIMIT),
                params.cursor,
            )
        val ledger = params.ledger?.let { Ledger.ofKey(it) ?: throw ValidationFailedException("ledger", "invalid") }
        if (params.source != null &&
            EntrySource.entries.none { it.key == params.source }
        ) {
            throw ValidationFailedException("source", "invalid")
        }
        return EntryQuery(common, params.period, ledger, params.source, params.q?.trim()?.ifEmpty { null }, params.duplicates)
    }
}
