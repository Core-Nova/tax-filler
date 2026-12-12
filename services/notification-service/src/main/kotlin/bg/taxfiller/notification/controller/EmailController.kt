package bg.taxfiller.notification.controller

import bg.taxfiller.notification.dto.EmailCategoryChangeDto
import bg.taxfiller.notification.dto.EmailCategoryDto
import bg.taxfiller.notification.dto.EmailPreferencesDto
import bg.taxfiller.notification.dto.EmailPreferencesUpdateDto
import bg.taxfiller.notification.dto.UnsubscribeDto
import bg.taxfiller.notification.model.EmailCategoryState
import bg.taxfiller.notification.model.EmailEventCall
import bg.taxfiller.notification.service.EmailCategoryChange
import bg.taxfiller.notification.service.EmailEventService
import bg.taxfiller.notification.service.EmailPreferenceService
import bg.taxfiller.notification.service.UnsubscribeService
import bg.taxfiller.notification.service.UnsubscribeView
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.NoPermission
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import bg.taxfiller.web.NotFoundException
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/** The mail provider's webhook for bounces and complaints (U12): no token, the HMAC over the exact body bytes decides. */
@RestController
@RequestMapping("/webhooks")
class EmailEventController(
    private val events: EmailEventService,
) {
    @PostMapping("/email-events")
    @NoPermission("provider webhook, signature over the exact body checked")
    fun receive(
        @RequestHeader("X-Signature", required = false) signature: String?,
        @RequestHeader("X-Timestamp", required = false) timestamp: String?,
        @RequestBody body: ByteArray,
    ): ResponseEntity<Void> {
        events.receive(EmailEventCall(timestamp, signature, body))
        return ResponseEntity.accepted().build()
    }
}

/** One-click unsubscribe (U11, RFC 8058): the signed token in the link is the credential. */
@RestController
@RequestMapping("/email/unsubscribe")
class UnsubscribeController(
    private val service: UnsubscribeService,
) {
    /** Shows what the link is for and changes nothing, so a mail scanner that opens it unsubscribes nobody. */
    @GetMapping("/{token}")
    @NoPermission("unsubscribe link, the signed token names the account and category")
    fun view(
        @PathVariable token: String,
    ): UnsubscribeDto = toDto(service.view(token))

    /** `List-Unsubscribe-Post`: the provider or the person's mail app posts here; the same answer every time. */
    @PostMapping("/{token}")
    @NoPermission("unsubscribe link, the signed token names the account and category")
    fun unsubscribe(
        @PathVariable token: String,
    ): UnsubscribeDto = toDto(service.unsubscribe(token))

    private fun toDto(view: UnsubscribeView) = UnsubscribeDto(view.category.code, view.subscribed)
}

/** The caller's own e-mail preferences per category (U11); owner in person, like the other notification settings. */
@RestController
@RequestMapping("/email-preferences")
class EmailPreferenceController(
    private val service: EmailPreferenceService,
) {
    @GetMapping
    @Requires(PERMISSION, resource = ResourceTypes.SELF)
    fun view(principal: Principal): EmailPreferencesDto = toDto(service.view(accountOf(principal)))

    @PutMapping
    @Requires(PERMISSION, resource = ResourceTypes.SELF)
    fun update(
        principal: Principal,
        @RequestBody body: EmailPreferencesUpdateDto,
    ): EmailPreferencesDto = toDto(service.update(accountOf(principal), body.settings.map(::toChange)))

    private fun toChange(dto: EmailCategoryChangeDto) = EmailCategoryChange(dto.category, dto.enabled)

    private fun toDto(states: List<EmailCategoryState>) =
        EmailPreferencesDto(states.map { EmailCategoryDto(it.category.code, it.category.optional, it.enabled) })

    private fun accountOf(principal: Principal): UUID =
        runCatching { UUID.fromString(principal.subject) }.getOrNull() ?: throw NotFoundException()

    private companion object {
        const val PERMISSION = "account.manage"
    }
}
