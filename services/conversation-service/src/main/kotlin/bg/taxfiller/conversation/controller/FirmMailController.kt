package bg.taxfiller.conversation.controller

import bg.taxfiller.conversation.dto.FirmMailSettingsBody
import bg.taxfiller.conversation.dto.FirmMailSettingsInput
import bg.taxfiller.conversation.mapper.FirmMailDtoMapper
import bg.taxfiller.conversation.mapper.RecordDtoMapper
import bg.taxfiller.conversation.service.FirmMailSettingsService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import jakarta.validation.Valid
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

/**
 * The firm's mail settings (AF14, flag `firm.mail`; 404 while it is off, which is how the app learns it is off): every
 * member reads the address and the domain records, `firm.manage` sets them and runs the DNS check.
 */
@RestController
@RequestMapping("/mail-settings")
class FirmMailController(
    private val mapper: RecordDtoMapper,
    private val settings: FirmMailSettingsService,
) {
    @GetMapping
    @Requires("firm.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun get(principal: Principal): FirmMailSettingsBody = FirmMailDtoMapper.toBody(settings.read(mapper.caller(principal)))

    @PutMapping
    @Requires("firm.manage", resource = ResourceTypes.ACTIVE_FIRM)
    fun put(
        principal: Principal,
        @Valid @RequestBody body: FirmMailSettingsInput,
    ): FirmMailSettingsBody = FirmMailDtoMapper.toBody(settings.save(mapper.caller(principal), body))

    @PostMapping("/verify")
    @Requires("firm.manage", resource = ResourceTypes.ACTIVE_FIRM)
    fun verify(principal: Principal): FirmMailSettingsBody = FirmMailDtoMapper.toBody(settings.verify(mapper.caller(principal)))
}
