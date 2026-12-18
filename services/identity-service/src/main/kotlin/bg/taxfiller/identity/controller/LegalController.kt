package bg.taxfiller.identity.controller

import bg.taxfiller.identity.dto.LegalIndexDto
import bg.taxfiller.identity.mapper.LegalMapper
import bg.taxfiller.identity.model.LegalRefusal
import bg.taxfiller.identity.model.LegalRefusedException
import bg.taxfiller.identity.model.LegalText
import bg.taxfiller.identity.service.LegalDocumentService
import bg.taxfiller.security.authz.NoPermission
import bg.taxfiller.web.NotFoundException
import org.springframework.http.CacheControl
import org.springframework.http.HttpHeaders
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.time.Duration

/**
 * The legal documents in force (V05), public: `GET /v1/legal` lists them, `GET /v1/legal/{document}` answers one as
 * Markdown with its version in `Legal-Version` (the version a consent records), its date in force in
 * `Legal-Effective-Date` (absent while a draft) and an ETag by document, language and version; a matching
 * `If-None-Match` answers 304 (Spring compares the ETag of the answer).
 */
@RestController
@RequestMapping("/legal")
class LegalController(
    private val service: LegalDocumentService,
) {
    @GetMapping
    @NoPermission("public: lists the legal documents in force and their versions; no account data")
    fun index(): ResponseEntity<LegalIndexDto> =
        ResponseEntity
            .ok()
            .cacheControl(CACHE)
            .body(LegalMapper.index(service.languages(), service.documents()))

    @GetMapping("/{document}")
    @NoPermission("public: the text of a legal document in force, the same for everyone; no account data")
    fun document(
        @PathVariable document: String,
        @RequestParam(required = false) lang: String?,
        @RequestHeader(HttpHeaders.ACCEPT_LANGUAGE, required = false) acceptLanguage: String?,
    ): ResponseEntity<String> {
        val text =
            try {
                service.text(document, lang, acceptLanguage)
            } catch (e: LegalRefusedException) {
                throw notFound(e.reason)
            }
        return answer(text)
    }

    private fun answer(text: LegalText): ResponseEntity<String> {
        val builder =
            ResponseEntity
                .ok()
                .contentType(MediaType.parseMediaType(MARKDOWN))
                .cacheControl(CACHE)
                .eTag(text.etag)
                .header(HttpHeaders.CONTENT_LANGUAGE, text.language)
                .header(HttpHeaders.VARY, HttpHeaders.ACCEPT_LANGUAGE)
                .header(VERSION_HEADER, text.document.version)
        text.document.effective?.let { builder.header(EFFECTIVE_HEADER, it.toString()) }
        return builder.body(text.markdown)
    }

    private fun notFound(reason: LegalRefusal): NotFoundException =
        when (reason) {
            LegalRefusal.UNKNOWN_DOCUMENT -> NotFoundException("legal_document_not_found")
            LegalRefusal.UNKNOWN_LANGUAGE -> NotFoundException("legal_language_not_found")
        }

    companion object {
        const val MARKDOWN = "text/markdown;charset=UTF-8"
        const val VERSION_HEADER = "Legal-Version"
        const val EFFECTIVE_HEADER = "Legal-Effective-Date"
        private val CACHE = CacheControl.maxAge(Duration.ofMinutes(5)).cachePublic().mustRevalidate()
    }
}
