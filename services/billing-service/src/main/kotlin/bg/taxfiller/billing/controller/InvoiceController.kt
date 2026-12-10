package bg.taxfiller.billing.controller

import bg.taxfiller.billing.dto.InvoiceCreate
import bg.taxfiller.billing.dto.InvoiceData
import bg.taxfiller.billing.dto.InvoiceListParams
import bg.taxfiller.billing.dto.TransitionRequest
import bg.taxfiller.billing.mapper.PageParams
import bg.taxfiller.billing.model.InvoiceKind
import bg.taxfiller.billing.model.RecordFilters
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

/** Invoices and credit notes (`/v1/invoices`): list, make a draft, read, edit and delete a draft, issue and credit, history. */
@RestController
@RequestMapping("/invoices")
class InvoiceController(
    private val records: RecordEndpoints,
) {
    @GetMapping
    @Requires("invoice.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun list(
        principal: Principal,
        params: InvoiceListParams,
    ): RecordPage<InvoiceData> {
        val filters = RecordFilters(client = params.client, kind = params.kind, period = params.period)
        val query = records.mapper.query(params.status, filters, PageParams(params.q, params.sort, params.limit, params.cursor))
        return records.list(InvoiceKind, principal, query, InvoiceData::class.java)
    }

    @PostMapping
    @Requires("invoice.issue", resource = ResourceTypes.ACTIVE_FIRM)
    fun create(
        principal: Principal,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @Valid @RequestBody body: InvoiceCreate,
    ): ResponseEntity<RecordEnvelope<InvoiceData>> = records.create(InvoiceKind, principal, idempotencyKey, body, InvoiceData::class.java)

    @GetMapping("/{id}")
    @Requires("invoice.read", resource = "invoice")
    fun get(
        principal: Principal,
        @PathVariable id: UUID,
    ): ResponseEntity<RecordEnvelope<InvoiceData>> = records.get(Target(InvoiceKind, principal, id), InvoiceData::class.java)

    @PatchMapping("/{id}", consumes = [MergePatch.MEDIA_TYPE, "application/json"])
    @Requires("invoice.issue", resource = "invoice")
    fun edit(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody patch: JsonNode,
    ): ResponseEntity<RecordEnvelope<InvoiceData>> =
        records.edit(Target(InvoiceKind, principal, id), ifMatch, patch, InvoiceData::class.java)

    @DeleteMapping("/{id}")
    @Requires("invoice.issue", resource = "invoice")
    fun delete(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<Void> = records.delete(Target(InvoiceKind, principal, id), ifMatch)

    @PostMapping("/{id}/transitions")
    @Requires("invoice.issue", resource = "invoice")
    fun move(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: TransitionRequest,
    ): ResponseEntity<RecordEnvelope<InvoiceData>> =
        records.move(Target(InvoiceKind, principal, id), ifMatch, body, InvoiceData::class.java)

    @GetMapping("/{id}/history")
    @Requires("invoice.read", resource = "invoice")
    fun history(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestParam(required = false) limit: Int?,
        @RequestParam(required = false) cursor: String?,
    ): HistoryPage = records.history(Target(InvoiceKind, principal, id), limit, cursor)
}
