package bg.taxfiller.notification.controller

import bg.taxfiller.notification.dto.AdminTemplateListDto
import bg.taxfiller.notification.dto.AdminTemplatePreviewDto
import bg.taxfiller.notification.dto.AdminTestSendDto
import bg.taxfiller.notification.mapper.AdminTemplateMapper
import bg.taxfiller.notification.model.TemplateLocale
import bg.taxfiller.notification.service.AdminTemplateService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.web.NotFoundException
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

/**
 * The admin panel's e-mail templates (X18): list, preview with sample values, test send to the caller's own address.
 * Behind the flag `admin.email_templates` (404 while off, [AdminTemplatesFlagGate]); read needs `admin.templates.read`,
 * the send `admin.templates.send` (ADMIN, in person with a second factor, through the admin client).
 */
@RestController
@RequestMapping("/admin/templates")
class AdminTemplateController(
    private val templates: AdminTemplateService,
    private val mapper: AdminTemplateMapper,
) {
    @GetMapping
    @Requires("admin.templates.read")
    fun list(): AdminTemplateListDto = AdminTemplateListDto(templates.list().map(mapper::toDto))

    @GetMapping("/{name}/{locale}")
    @Requires("admin.templates.read")
    fun preview(
        @PathVariable name: String,
        @PathVariable locale: String,
    ): AdminTemplatePreviewDto {
        val parsed = localeOf(locale)
        return mapper.toDto(name, parsed, templates.preview(name, parsed))
    }

    @PostMapping("/{name}/{locale}/test-send")
    @Requires("admin.templates.send")
    fun testSend(
        principal: Principal,
        @PathVariable name: String,
        @PathVariable locale: String,
    ): AdminTestSendDto {
        val parsed = localeOf(locale)
        templates.testSend(accountOf(principal), name, parsed)
        return mapper.sent(name, parsed)
    }

    private fun localeOf(code: String): TemplateLocale = TemplateLocale.fromCode(code) ?: throw NotFoundException("locale_not_found")
}
