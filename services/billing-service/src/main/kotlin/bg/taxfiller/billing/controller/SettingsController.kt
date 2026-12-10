package bg.taxfiller.billing.controller

import bg.taxfiller.billing.dto.BillingSettingsData
import bg.taxfiller.billing.mapper.PaymentDtoMapper
import bg.taxfiller.billing.service.BillingSettingsService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import jakarta.validation.Valid
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

/** The firm's billing settings (`/v1/settings`): payment term, overdue days, pause on overdue, first invoice number. */
@RestController
@RequestMapping("/settings")
class SettingsController(
    private val records: RecordEndpoints,
    private val settings: BillingSettingsService,
    private val mapper: PaymentDtoMapper,
) {
    @GetMapping
    @Requires("invoice.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun get(principal: Principal): BillingSettingsData = mapper.settings(settings.get(records.mapper.caller(principal)))

    @PutMapping
    @Requires("firm.manage", resource = ResourceTypes.ACTIVE_FIRM)
    fun put(
        principal: Principal,
        @Valid @RequestBody body: BillingSettingsData,
    ): BillingSettingsData = mapper.settings(settings.change(records.mapper.caller(principal), mapper.change(body)))
}
