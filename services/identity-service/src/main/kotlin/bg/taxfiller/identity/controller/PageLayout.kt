package bg.taxfiller.identity.controller

import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.security.web.csrf.CsrfToken
import org.springframework.web.util.HtmlUtils
import java.nio.charset.StandardCharsets

/**
 * The shared frame of every identity page: head, brand, language switch, one card. The stylesheet is the only
 * style source (`/assets/identity.css`), so the pages work under `default-src 'self'` with no inline style or script.
 */
object PageLayout {
    const val STYLESHEET = "/assets/identity.css"
    private const val PRODUCT = "Danak"

    private val htmlType = MediaType(MediaType.TEXT_HTML, StandardCharsets.UTF_8)

    fun esc(text: String): String = HtmlUtils.htmlEscape(text)

    fun csrfField(csrf: CsrfToken): String = """<input type="hidden" name="${esc(csrf.parameterName)}" value="${esc(csrf.token)}">"""

    fun response(
        status: HttpStatus,
        body: String,
    ): ResponseEntity<String> = ResponseEntity.status(status).contentType(htmlType).body(body)

    /** A message the screen reader announces at once (`role="alert"`); [id] lets a field point at it. */
    fun alert(
        lang: PageLang,
        text: String,
        id: String = "form-error",
    ): String = """<p class="alert" role="alert" id="$id"><strong>${esc(Msg.ERROR_LEAD.text(lang))}</strong> ${esc(text)}</p>"""

    /** [langQuery] is what the language links keep of the current query, such as `error=locked&`. */
    fun render(
        lang: PageLang,
        title: String,
        body: String,
        langQuery: String = "",
        heading: String = title,
    ): String =
        """<!DOCTYPE html>
<html lang="${lang.tag}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>${esc(title)} · $PRODUCT</title>
<link rel="stylesheet" href="$STYLESHEET">
</head>
<body><div class="page">
<header class="top"><span class="brand">$PRODUCT</span>
${languageLinks(lang, langQuery)}</header>
<main class="card"><h1>${esc(heading)}</h1>
$body
</main></div></body></html>"""

    private fun languageLinks(
        current: PageLang,
        langQuery: String,
    ): String {
        val links =
            PageLang.entries.joinToString("") {
                val here = if (it == current) " aria-current=\"true\"" else ""
                """<a href="?$langQuery${PageLanguages.PARAM}=${it.tag}" lang="${it.tag}" hreflang="${it.tag}"$here>${it.tag.uppercase()}</a>"""
            }
        return """<nav class="lang" aria-label="${esc(Msg.LANGUAGE.text(current))}">$links</nav>"""
    }
}
