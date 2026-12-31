package bg.taxfiller.billing.controller

import bg.taxfiller.billing.dto.InvoiceTotalData
import bg.taxfiller.billing.dto.InvoiceTotalList
import bg.taxfiller.billing.dto.MoneyData
import bg.taxfiller.billing.service.InvoiceTotalsService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/** `GET /v1/invoice-totals`: the totals of named invoices, for insights-service's money reports. */
@RestController
class InvoiceTotalsController(
    private val records: RecordEndpoints,
    private val totals: InvoiceTotalsService,
) {
    @GetMapping("/invoice-totals")
    @Requires("invoice.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun list(
        principal: Principal,
        @RequestParam(required = false) ids: List<UUID>?,
    ): InvoiceTotalList =
        InvoiceTotalList(
            totals
                .totals(records.mapper.caller(principal), ids.orEmpty())
                .map {
                    InvoiceTotalData(
                        it.invoiceId,
                        MoneyData(it.amount.toPlainString(), it.currency),
                        MoneyData(it.paid.toPlainString(), it.currency),
                        MoneyData(it.credited.toPlainString(), it.currency),
                    )
                },
        )
}
