package bg.taxfiller.billing.controller

import bg.taxfiller.billing.dto.CheckoutLink
import bg.taxfiller.billing.dto.InvoiceData
import bg.taxfiller.billing.dto.PortalListParams
import bg.taxfiller.billing.mapper.PaymentDtoMapper
import bg.taxfiller.billing.model.RecordQuery
import bg.taxfiller.billing.service.PortalInvoiceService
import bg.taxfiller.records.IfMatch
import bg.taxfiller.records.RecordEnvelope
import bg.taxfiller.records.RecordPage
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.DecidedInService
import bg.taxfiller.security.authz.Requires
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/** Invoices as a client's portal contact sees and pays them (`/v1/portal/invoices`). */
@RestController
@RequestMapping("/portal/invoices")
class PortalInvoiceController(
    private val records: RecordEndpoints,
    private val portal: PortalInvoiceService,
    private val payments: PaymentDtoMapper,
) {
    @GetMapping
    @DecidedInService("portal.read", reason = "a list: each client group the contact has portal access to is decided on its own")
    fun list(
        principal: Principal,
        params: PortalListParams,
    ): RecordPage<InvoiceData> {
        val page = portal.list(records.mapper.caller(principal), params.limit ?: RecordQuery.DEFAULT_LIMIT, params.cursor)
        return records.mapper.portalPage(page, InvoiceData::class.java)
    }

    @GetMapping("/{id}")
    @Requires("portal.read", resource = "invoice")
    fun get(
        principal: Principal,
        @PathVariable id: UUID,
    ): ResponseEntity<RecordEnvelope<InvoiceData>> {
        val view = portal.get(records.mapper.caller(principal), id)
        return ResponseEntity
            .ok()
            .eTag(
                IfMatch.etag(view.record.version),
            ).body(records.mapper.portalEnvelope(view, InvoiceData::class.java))
    }

    @PostMapping("/{id}/checkout")
    @Requires("portal.pay", resource = "invoice")
    fun checkout(
        principal: Principal,
        @PathVariable id: UUID,
    ): CheckoutLink = payments.checkout(portal.checkout(records.mapper.caller(principal), id))
}
