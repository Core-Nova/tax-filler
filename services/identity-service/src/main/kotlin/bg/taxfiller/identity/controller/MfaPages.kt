package bg.taxfiller.identity.controller

import bg.taxfiller.identity.model.TotpEnrolment
import org.springframework.security.web.csrf.CsrfToken
import org.springframework.web.util.HtmlUtils

/** The server-rendered pages of the second step of sign-in. Plain HTML: the sign-in form is server-rendered too. */
object MfaPages {
    fun verify(
        csrf: CsrfToken,
        error: String?,
    ): String =
        page(
            "Two-step verification",
            """
            <p>Enter the 6-digit code from your authenticator app, or one of your recovery codes.</p>
            ${errorLine(error)}
            <form method="post" action="/login/otp">
              ${csrfField(csrf)}
              <p><input name="code" autocomplete="one-time-code" inputmode="text" autofocus required maxlength="32"></p>
              <button type="submit">Verify</button>
            </form>
            """.trimIndent(),
        )

    fun enrol(
        csrf: CsrfToken,
        enrolment: TotpEnrolment,
        error: String?,
    ): String =
        page(
            "Set up two-step verification",
            """
            <p>Accounts with administrative access need a second step. Add this account to an authenticator app
            (scan the link below as a QR code or type the key), then enter the code the app shows.</p>
            <p>Key: <code id="secret">${esc(enrolment.secret)}</code></p>
            <p>Setup link: <code id="otpauth">${esc(enrolment.otpauthUri)}</code></p>
            ${errorLine(error)}
            <form method="post" action="/login/otp/enrol">
              ${csrfField(csrf)}
              <p><input name="code" autocomplete="one-time-code" inputmode="numeric" autofocus required maxlength="8"></p>
              <button type="submit">Confirm</button>
            </form>
            """.trimIndent(),
        )

    fun recoveryCodes(
        csrf: CsrfToken,
        codes: List<String>,
    ): String =
        page(
            "Recovery codes",
            """
            <p>Keep these recovery codes somewhere safe. Each works once if you lose your authenticator.
            They are shown only now.</p>
            <ul id="recovery-codes">${codes.joinToString("") { "<li><code>${esc(it)}</code></li>" }}</ul>
            <form method="post" action="/login/otp/done">
              ${csrfField(csrf)}
              <button type="submit">I saved them, continue</button>
            </form>
            """.trimIndent(),
        )

    fun locked(): String = page("Too many attempts", "<p>Too many wrong codes. Try again in a few minutes.</p>")

    private fun errorLine(error: String?) = if (error == null) "" else """<p role="alert">${esc(error)}</p>"""

    private fun csrfField(csrf: CsrfToken) = """<input type="hidden" name="${esc(csrf.parameterName)}" value="${esc(csrf.token)}">"""

    private fun esc(text: String) = HtmlUtils.htmlEscape(text)

    private fun page(
        title: String,
        body: String,
    ) = """<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title></head>
<body><main><h1>${esc(title)}</h1>
$body
</main></body></html>"""
}
