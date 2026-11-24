package bg.taxfiller.identity.controller

import bg.taxfiller.identity.controller.PageLayout.alert
import bg.taxfiller.identity.controller.PageLayout.csrfField
import bg.taxfiller.identity.controller.PageLayout.esc
import bg.taxfiller.identity.model.TotpEnrolment
import org.springframework.security.web.csrf.CsrfToken

/** The server-rendered pages of the second step of sign-in, in the shared frame of [PageLayout]. Element ids are relied on by tests. */
object MfaPages {
    fun verify(
        lang: PageLang,
        csrf: CsrfToken,
        error: Msg?,
    ): String =
        PageLayout.render(
            lang,
            Msg.MFA_TITLE.text(lang),
            """
            <p class="lead">${esc(Msg.MFA_LEAD.text(lang))}</p>
            ${errorLine(lang, error)}
            <form method="post" action="/login/otp">
              ${csrfField(csrf)}
              ${codeField(lang, error, "text", "32")}
              <button class="btn" type="submit">${esc(Msg.VERIFY.text(lang))}</button>
            </form>
            """.trimIndent(),
        )

    fun enrol(
        lang: PageLang,
        csrf: CsrfToken,
        enrolment: TotpEnrolment,
        error: Msg?,
    ): String =
        PageLayout.render(
            lang,
            Msg.ENROL_TITLE.text(lang),
            """
            <p class="lead">${esc(Msg.ENROL_LEAD.text(lang))}</p>
            <div class="key"><span class="key-label">${esc(
                Msg.KEY.text(lang),
            )}</span><code id="secret">${esc(enrolment.secret)}</code></div>
            <div class="key"><span class="key-label">${esc(
                Msg.SETUP_LINK.text(lang),
            )}</span><code id="otpauth">${esc(enrolment.otpauthUri)}</code></div>
            ${errorLine(lang, error)}
            <form method="post" action="/login/otp/enrol">
              ${csrfField(csrf)}
              ${codeField(lang, error, "numeric", "8")}
              <button class="btn" type="submit">${esc(Msg.CONFIRM.text(lang))}</button>
            </form>
            """.trimIndent(),
        )

    fun recoveryCodes(
        lang: PageLang,
        csrf: CsrfToken,
        codes: List<String>,
    ): String =
        PageLayout.render(
            lang,
            Msg.RECOVERY_TITLE.text(lang),
            """
            <p class="lead">${esc(Msg.RECOVERY_LEAD.text(lang))}</p>
            <ul id="recovery-codes" class="codes">${codes.joinToString("") { "<li><code>${esc(it)}</code></li>" }}</ul>
            <form method="post" action="/login/otp/done">
              ${csrfField(csrf)}
              <button class="btn" type="submit">${esc(Msg.RECOVERY_DONE.text(lang))}</button>
            </form>
            """.trimIndent(),
        )

    fun locked(lang: PageLang): String =
        PageLayout.render(lang, Msg.LOCKED_TITLE.text(lang), """<p class="lead">${esc(Msg.LOCKED_LEAD.text(lang))}</p>""")

    private fun errorLine(
        lang: PageLang,
        error: Msg?,
    ) = error?.let { alert(lang, it.text(lang)) }.orEmpty()

    private fun codeField(
        lang: PageLang,
        error: Msg?,
        inputMode: String,
        maxLength: String,
    ): String {
        val invalid = if (error == null) "" else " aria-invalid=\"true\" aria-describedby=\"form-error\""
        return """<div class="field"><label for="code">${esc(Msg.CODE.text(lang))}</label>
              <input id="code" name="code" type="text" autocomplete="one-time-code" inputmode="$inputMode" autocapitalize="none"
                spellcheck="false" autofocus required maxlength="$maxLength"$invalid></div>"""
    }
}
