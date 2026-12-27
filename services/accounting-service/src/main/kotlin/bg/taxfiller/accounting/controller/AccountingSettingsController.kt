package bg.taxfiller.accounting.controller

import bg.taxfiller.accounting.dto.AccountingSettingsChange
import bg.taxfiller.accounting.dto.AccountingSettingsData
import bg.taxfiller.accounting.mapper.RequestMapper
import bg.taxfiller.accounting.model.AccountingSettings
import bg.taxfiller.accounting.service.SettingService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import jakarta.validation.Valid
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

/** The firm's choices for its bookkeeping (`/v1/accounting-settings`). */
@RestController
@RequestMapping("/accounting-settings")
class AccountingSettingsController(
    private val settings: SettingService,
    private val requests: RequestMapper,
) {
    @GetMapping
    @Requires("accounting.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun get(principal: Principal): AccountingSettingsData = data(settings.get(requests.caller(principal)))

    @PutMapping
    @Requires("firm.manage", resource = ResourceTypes.ACTIVE_FIRM)
    fun change(
        principal: Principal,
        @Valid @RequestBody body: AccountingSettingsChange,
    ): AccountingSettingsData = data(settings.change(requests.caller(principal), body.version!!, body.requireApproval!!))

    private fun data(settings: AccountingSettings) = AccountingSettingsData(settings.version, settings.requireApproval, settings.updatedAt)
}
