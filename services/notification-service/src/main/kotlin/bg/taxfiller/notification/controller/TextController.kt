package bg.taxfiller.notification.controller

import bg.taxfiller.notification.dto.TextCostsDto
import bg.taxfiller.notification.dto.TextSettingsDto
import bg.taxfiller.notification.dto.TextSettingsUpdateDto
import bg.taxfiller.notification.mapper.TextDtoMapper
import bg.taxfiller.notification.service.TextCostService
import bg.taxfiller.notification.service.TextEventService
import bg.taxfiller.notification.service.TextPreferenceService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.NoPermission
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.time.YearMonth
import java.time.format.DateTimeParseException

/** The text provider's inbound webhook (AF21): STOP and the like. No token: the HMAC over the exact body decides. */
@RestController
@RequestMapping("/webhooks")
class TextEventController(
    private val events: TextEventService,
) {
    @PostMapping("/text-events")
    @NoPermission("provider webhook, signature over the exact body checked")
    fun receive(
        @RequestHeader("X-Signature", required = false) signature: String?,
        @RequestHeader("X-Timestamp", required = false) timestamp: String?,
        @RequestBody body: ByteArray,
    ): ResponseEntity<Void> {
        events.receive(timestamp, signature, body)
        return ResponseEntity.accepted().build()
    }
}

/** A person's own text settings (AF21) and the active firm's text costs. */
@RestController
@RequestMapping("/notifications")
class TextSettingsController(
    private val settings: TextPreferenceService,
    private val costs: TextCostService,
    private val mapper: TextDtoMapper,
) {
    @GetMapping("/preferences/texts")
    @Requires(PERMISSION, resource = ResourceTypes.SELF)
    fun texts(principal: Principal): TextSettingsDto = mapper.toDto(settings.view(accountOf(principal)))

    @PutMapping("/preferences/texts")
    @Requires(PERMISSION, resource = ResourceTypes.SELF)
    fun updateTexts(
        principal: Principal,
        @RequestBody body: TextSettingsUpdateDto,
    ): TextSettingsDto = mapper.toDto(settings.update(accountOf(principal), body.viberOptIn, body.stopped))

    @GetMapping("/text-costs")
    @Requires("firm.manage", resource = ResourceTypes.ACTIVE_FIRM)
    fun textCosts(
        principal: Principal,
        @RequestParam(required = false) month: String?,
    ): TextCostsDto = mapper.toDto(costs.summary(firmOf(principal), month?.let(::monthOf)))

    private fun monthOf(raw: String): YearMonth =
        try {
            YearMonth.parse(raw)
        } catch (_: DateTimeParseException) {
            throw ProblemException(HttpStatus.BAD_REQUEST, "invalid_month", "The month is yyyy-mm")
        }

    private companion object {
        const val PERMISSION = "account.manage"
    }
}
