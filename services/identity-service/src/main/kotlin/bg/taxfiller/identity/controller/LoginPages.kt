package bg.taxfiller.identity.controller

import bg.taxfiller.identity.controller.PageLayout.alert
import bg.taxfiller.identity.controller.PageLayout.csrfField
import bg.taxfiller.identity.controller.PageLayout.esc
import org.springframework.security.web.csrf.CsrfToken

/** Why the sign-in form is shown again; [param] is the value of `?error=` (blank for wrong credentials). */
enum class LoginError(
    val param: String,
    val message: Msg,
) {
    CREDENTIALS("", Msg.LOGIN_ERROR_CREDENTIALS),
    LOCKED("locked", Msg.LOGIN_ERROR_LOCKED),
    UNVERIFIED("unverified", Msg.LOGIN_ERROR_UNVERIFIED),
    ;

    companion object {
        /** Anything unknown is a wrong-credentials message, so a hand-made URL shows nothing more. */
        fun of(param: String): LoginError = entries.firstOrNull { it.param == param } ?: CREDENTIALS
    }
}

/** The sign-in and sign-out pages. The form posts to Spring Security's `/login`; field names stay `username` and `password`. */
object LoginPages {
    fun login(
        lang: PageLang,
        csrf: CsrfToken,
        error: LoginError?,
        signedOut: Boolean,
        webBaseUrl: String,
    ): String {
        val invalid = if (error == null) "" else " aria-invalid=\"true\" aria-describedby=\"form-error\""
        val notice = if (signedOut && error == null) """<p class="notice" role="status">${esc(Msg.SIGNED_OUT.text(lang))}</p>""" else ""
        val body =
            """
            <p class="lead">${esc(Msg.LOGIN_LEAD.text(lang))}</p>
            $notice${error?.let { alert(lang, it.message.text(lang)) }.orEmpty()}
            <form method="post" action="/login">
              ${csrfField(csrf)}
              <div class="field"><label for="username">${esc(Msg.EMAIL.text(lang))}</label>
              <input id="username" name="username" type="email" autocomplete="username" autocapitalize="none"
                spellcheck="false" inputmode="email" autofocus required$invalid></div>
              <div class="field"><label for="password">${esc(Msg.PASSWORD.text(lang))}</label>
              <input id="password" name="password" type="password" autocomplete="current-password" required$invalid></div>
              <button class="btn" type="submit">${esc(Msg.LOGIN_SUBMIT.text(lang))}</button>
            </form>
            <div class="divider">
              <a class="link" href="${esc(webBaseUrl)}/forgot-password">${esc(Msg.FORGOT_PASSWORD.text(lang))}</a>
              <p class="muted">${esc(Msg.NO_ACCOUNT.text(lang))}</p>
              <a class="btn btn-secondary" href="${esc(webBaseUrl)}/sign-up">${esc(Msg.CREATE_ACCOUNT.text(lang))}</a>
            </div>
            """.trimIndent()
        val keep = error?.let { "error=${it.param}&" }.orEmpty().ifEmpty { if (signedOut) "logout&" else "" }
        return PageLayout.render(lang, Msg.LOGIN_TITLE.text(lang), body, keep, Msg.LOGIN_HEADING.text(lang))
    }

    fun logout(
        lang: PageLang,
        csrf: CsrfToken,
    ): String =
        PageLayout.render(
            lang,
            Msg.LOGOUT_TITLE.text(lang),
            """
            <p class="lead">${esc(Msg.LOGOUT_LEAD.text(lang))}</p>
            <form method="post" action="/logout">
              ${csrfField(csrf)}
              <button class="btn" type="submit">${esc(Msg.LOGOUT_SUBMIT.text(lang))}</button>
            </form>
            """.trimIndent(),
        )
}
