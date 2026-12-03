package bg.taxfiller.notification.controller

import bg.taxfiller.notification.dto.TemplateSummaryDto
import bg.taxfiller.notification.mapper.TemplateSummaryMapper
import bg.taxfiller.notification.model.TemplateLocale
import bg.taxfiller.notification.service.TemplatePreviewService
import bg.taxfiller.security.authz.NoPermission
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.versioning.Unversioned
import org.springframework.context.annotation.Profile
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController

/**
 * Template preview for whoever edits copy. Registered only in the dev and local profiles (see the
 * config), so it does not exist in a deployed service.
 */
@Profile("dev", "local")
@RestController
@Unversioned
class DevTemplateController(
    private val previews: TemplatePreviewService,
    private val mapper: TemplateSummaryMapper,
) {
    @GetMapping("/dev/templates")
    @NoPermission(DEV_ONLY)
    fun list(): List<TemplateSummaryDto> = previews.list().map(mapper::toDto)

    /** `format=txt` returns the plain-text version instead of the HTML one. */
    @GetMapping("/dev/templates/{name}/{locale}")
    @NoPermission(DEV_ONLY)
    fun preview(
        @PathVariable name: String,
        @PathVariable locale: String,
        @RequestParam(defaultValue = "html") format: String,
    ): ResponseEntity<String> {
        val parsed = TemplateLocale.fromCode(locale) ?: throw NotFoundException("locale_not_found")
        val rendered = previews.preview(name, parsed) ?: throw NotFoundException("template_not_found")
        val plain = format == "txt"
        return ResponseEntity
            .ok()
            .contentType(if (plain) PLAIN else HTML)
            .body(if (plain) rendered.text else rendered.html)
    }

    private companion object {
        const val DEV_ONLY = "dev and local profiles only; template text with sample values, no user data"
        val HTML = MediaType("text", "html", Charsets.UTF_8)
        val PLAIN = MediaType("text", "plain", Charsets.UTF_8)
    }
}
