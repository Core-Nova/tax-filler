package bg.taxfiller.notification.service

import bg.taxfiller.notification.client.EmailSender
import bg.taxfiller.notification.client.RecipientDirectory
import bg.taxfiller.notification.client.RecipientDirectoryUnavailableException
import bg.taxfiller.notification.model.EmailTemplate
import bg.taxfiller.notification.model.OutgoingEmail
import bg.taxfiller.notification.model.RenderedEmail
import bg.taxfiller.notification.model.TemplateLocale
import bg.taxfiller.notification.repository.TemplateRepository
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.ProblemException
import org.slf4j.LoggerFactory
import org.springframework.http.HttpStatus
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

/** What the test send needs besides the templates: the address lookup, the provider and the clock. */
class TestSendEffects(
    val directory: RecipientDirectory,
    val sender: EmailSender,
    val clock: Clock,
)

/**
 * The admin panel's view of the e-mail templates (X18): the list, a preview rendered with the templates' own synthetic
 * sample values (never a person's data) and a test send to the signed-in admin's own verified address, which identity-service
 * gives through the recipient directory. The address is looked up for this one send and is never stored, logged or returned.
 * At most [LIMIT] test sends per admin and [WINDOW]; the mail has the subject prefix [PREFIX] and a header that marks it.
 */
class AdminTemplateService(
    private val templates: TemplateRepository,
    private val validator: ParamValidator,
    private val renderer: TemplateRenderer,
    private val effects: TestSendEffects,
) {
    private val log = LoggerFactory.getLogger(AdminTemplateService::class.java)
    private val recent = ConcurrentHashMap<UUID, ArrayDeque<Instant>>()

    fun list(): List<EmailTemplate> = templates.all()

    /** 404 `template_not_found` for an unknown name. */
    fun preview(
        name: String,
        locale: TemplateLocale,
    ): RenderedEmail {
        val template = templates.find(name) ?: throw NotFoundException("template_not_found")
        return renderer.render(template, locale, validator.validate(template, template.sampleParams()))
    }

    /** Sends the sample mail to [admin]'s own address. 409 `no_verified_address`, 503 `address_unavailable`, 429 `rate_limited`, 502 `send_failed`. */
    fun testSend(
        admin: UUID,
        name: String,
        locale: TemplateLocale,
    ) {
        val rendered = preview(name, locale)
        val address = addressOf(admin)
        takeSlot(admin)
        val mail = OutgoingEmail(address, PREFIX + rendered.subject, rendered.html, rendered.text, headers = mapOf(MARK to "1"))
        try {
            effects.sender.send(mail)
        } catch (e: Exception) {
            log.warn("test send failed template={} locale={} error={}", name.take(MAX_LOGGED), locale.code, e.javaClass.simpleName)
            throw ProblemException(HttpStatus.BAD_GATEWAY, "send_failed", "The test mail could not be sent")
        }
        log.info("test send template={} locale={} admin={}", name.take(MAX_LOGGED), locale.code, admin)
    }

    private fun addressOf(admin: UUID): String {
        val email =
            try {
                effects.directory.lookup(admin).email
            } catch (e: RecipientDirectoryUnavailableException) {
                log.warn("test send: address not available reason={}", e.reason)
                throw ProblemException(HttpStatus.SERVICE_UNAVAILABLE, "address_unavailable", "The address could not be looked up")
            }
        return email ?: throw ProblemException(HttpStatus.CONFLICT, "no_verified_address", "The account has no verified address")
    }

    private fun takeSlot(admin: UUID) {
        val now = effects.clock.instant()
        val times = recent.computeIfAbsent(admin) { ArrayDeque() }
        synchronized(times) {
            while (times.isNotEmpty() && times.first() < now.minus(WINDOW)) times.removeFirst()
            if (times.size >= LIMIT) throw ProblemException(HttpStatus.TOO_MANY_REQUESTS, "rate_limited", "Too many test mails")
            times.addLast(now)
        }
    }

    companion object {
        const val LIMIT = 5
        val WINDOW: Duration = Duration.ofHours(1)
        const val PREFIX = "[TEST] "
        const val MARK = "X-Taxfiller-Test"
        private const val MAX_LOGGED = 64
    }
}
