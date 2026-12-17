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

    // no longer sent by the sign-in form (a lock reads like a wrong password); a Google sign-in of a locked account still comes here
    LOCKED("locked", Msg.LOGIN_ERROR_CREDENTIALS),
    UNVERIFIED("unverified", Msg.LOGIN_ERROR_UNVERIFIED),

    // sign in with Google (GS08): the states of the flow that come back to this page
    GOOGLE_CANCELLED("google_cancelled", Msg.GOOGLE_ERROR_CANCELLED),
    GOOGLE_UNVERIFIED("google_unverified", Msg.GOOGLE_ERROR_UNVERIFIED),
    GOOGLE_UNAVAILABLE("google_unavailable", Msg.GOOGLE_ERROR_UNAVAILABLE),
    GOOGLE_FAILED("google_failed", Msg.GOOGLE_ERROR_FAILED),
    GOOGLE_NOT_ALLOWED("google_not_allowed", Msg.GOOGLE_ERROR_NOT_ALLOWED),
    GOOGLE_IN_USE("google_in_use", Msg.GOOGLE_ERROR_IN_USE),
    GOOGLE_ALREADY_LINKED("google_already_linked", Msg.GOOGLE_ERROR_ALREADY_LINKED),
    ;

    /** The Google states point at the Google button, not at the email and password fields. */
    val aboutFields: Boolean get() = !param.startsWith("google_")

    companion object {
        /** Anything unknown is a wrong-credentials message, so a hand-made URL shows nothing more. */
        fun of(param: String): LoginError = entries.firstOrNull { it.param == param } ?: CREDENTIALS
    }
}

/**
 * What the sign-in page shows besides the form: the error, the signed-out notice, the base of the web app's links,
 * whether the Google button is drawn ([google]), whether a Google link waits for this password sign-in ([googleLinkPending]) and
 * the address to fill the e-mail field with ([email]: the account of that waiting link, read from the session).
 */
data class LoginView(
    val error: LoginError?,
    val signedOut: Boolean,
    val webBaseUrl: String,
    val google: Boolean = false,
    val googleLinkPending: Boolean = false,
    val email: String? = null,
) {
    /** Never prints the address. */
    override fun toString(): String = "LoginView(error=$error, googleLinkPending=$googleLinkPending)"
}

/** The sign-in and sign-out pages. The form posts to Spring Security's `/login`; field names stay `username` and `password`. */
object LoginPages {
    fun login(
        lang: PageLang,
        csrf: CsrfToken,
        view: LoginView,
    ): String {
        val error = view.error
        val invalid = if (error == null || !error.aboutFields) "" else " aria-invalid=\"true\" aria-describedby=\"form-error\""
        val body =
            """
            <p class="lead">${esc(Msg.LOGIN_LEAD.text(lang))}</p>
            ${notice(lang, view)}${error?.let { alert(lang, it.message.text(lang)) }.orEmpty()}
            <form method="post" action="/login">
              ${csrfField(csrf)}
              <div class="field"><label for="username">${esc(Msg.EMAIL.text(lang))}</label>
              <input id="username" name="username" type="email" autocomplete="username" autocapitalize="none"
                spellcheck="false" inputmode="email"${emailValue(view)} required$invalid></div>
              <div class="field"><label for="password">${esc(Msg.PASSWORD.text(lang))}</label>
              <input id="password" name="password" type="password" autocomplete="current-password"
                ${passwordFocus(view)}required$invalid></div>
              <button class="btn" type="submit">${esc(Msg.LOGIN_SUBMIT.text(lang))}</button>
            </form>
            ${if (view.google && !view.googleLinkPending) GooglePages.button(lang) else ""}
            <div class="divider">
              <a class="link" href="${esc(view.webBaseUrl)}/forgot-password">${esc(Msg.FORGOT_PASSWORD.text(lang))}</a>
              <p class="muted">${esc(Msg.NO_ACCOUNT.text(lang))}</p>
              <a class="btn btn-secondary" href="${esc(view.webBaseUrl)}/sign-up">${esc(Msg.CREATE_ACCOUNT.text(lang))}</a>
            </div>
            """.trimIndent()
        val keep =
            error?.let { "error=${it.param}&" }.orEmpty().ifEmpty {
                when {
                    view.googleLinkPending -> "google=link&"
                    view.signedOut -> "logout&"
                    else -> ""
                }
            }
        return PageLayout.render(lang, Msg.LOGIN_TITLE.text(lang), body, keep, Msg.LOGIN_HEADING.text(lang))
    }

    /**
     * The e-mail field: filled with the linked account's address (editable: another address just signs in to that account and
     * drops the waiting link) and then the focus goes to the password; otherwise empty and focused.
     */
    private fun emailValue(view: LoginView): String = view.email?.let { """ value="${esc(it)}"""" } ?: " autofocus"

    private fun passwordFocus(view: LoginView): String = if (view.email != null) "autofocus " else ""

    private fun notice(
        lang: PageLang,
        view: LoginView,
    ): String {
        val text =
            when {
                view.error != null -> return ""
                view.googleLinkPending -> Msg.GOOGLE_LINK_PENDING
                view.signedOut -> Msg.SIGNED_OUT
                else -> return ""
            }
        return """<p class="notice" role="status">${esc(text.text(lang))}</p>"""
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
