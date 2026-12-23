package bg.taxfiller.identity.controller

import bg.taxfiller.identity.controller.PageLayout.alert
import bg.taxfiller.identity.controller.PageLayout.csrfField
import bg.taxfiller.identity.controller.PageLayout.esc
import bg.taxfiller.identity.model.AppReturn
import org.springframework.security.web.csrf.CsrfToken

/** The links of the sign-up page: the terms and the privacy notice of the web app. */
data class LegalLinks(
    val terms: String,
    val privacy: String,
)

/**
 * The Google pages (GS08): the "Sign in with Google" button, the terms page of a Google sign-up and the confirmation page of a
 * link started from the account page, and the re-authentication step before deleting an account without a password. No script and no inline style (the CSP); the G mark is inline SVG with fill attributes.
 */
object GooglePages {
    /**
     * Google's standard "G" in its four colours, drawn on a 48-unit grid and shown at 18 px as Google's branding guidelines
     * ask for the sign-in button [verify the sizes against the current guidelines]. Decorative: the text names the action.
     */
    private const val G_MARK =
        """<svg class="g-mark" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" """ +
            """width="18" height="18" aria-hidden="true" focusable="false">""" +
            """<path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0""" +
            """ 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>""" +
            """<path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26""" +
            """ 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>""" +
            """<path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92""" +
            """ 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>""" +
            """<path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26""" +
            """ 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>""" +
            """</svg>"""

    const val START_PATH = "/oauth2/authorization/google"
    const val TERMS_PATH = "/login/google/terms"
    const val LINK_PATH = "/login/google/link"
    const val CONFIRM_PATH = "/login/google/confirm"

    /** A plain link (keyboard and screen reader friendly), drawn after the password form with an "or" between them. */
    fun button(lang: PageLang): String =
        """
        <p class="or" aria-hidden="true"><span>${esc(Msg.OR.text(lang))}</span></p>
        <a class="btn-google" href="$START_PATH">$G_MARK<span>${esc(Msg.GOOGLE_SIGN_IN.text(lang))}</span></a>
        """.trimIndent()

    /** The terms page of a Google sign-up: one required checkbox, create or cancel. [missing]: posted without the box. */
    fun terms(
        lang: PageLang,
        csrf: CsrfToken,
        links: LegalLinks,
        missing: Boolean,
    ): String {
        val invalid = if (missing) " aria-invalid=\"true\" aria-describedby=\"form-error\"" else ""
        val body =
            """
            <p class="lead">${esc(Msg.TERMS_LEAD.text(lang))}</p>
            ${if (missing) alert(lang, Msg.TERMS_REQUIRED.text(lang)) else ""}
            <form method="post" action="$TERMS_PATH">
              ${csrfField(csrf)}
              <div class="field check"><input id="accept" name="accept" type="checkbox" value="yes" required$invalid>
              <label for="accept">${esc(
                Msg.TERMS_ACCEPT_BEFORE.text(lang),
            )}<a href="${esc(links.terms)}">${esc(Msg.TERMS_LINK.text(lang))}</a>${esc(
                Msg.TERMS_AND.text(lang),
            )}<a href="${esc(links.privacy)}">${esc(Msg.PRIVACY_LINK.text(lang))}</a>.</label></div>
              <button class="btn" type="submit">${esc(Msg.TERMS_SUBMIT.text(lang))}</button>
            </form>
            <form method="post" action="$TERMS_PATH/cancel" class="divider">
              ${csrfField(csrf)}
              <button class="btn btn-secondary" type="submit">${esc(Msg.CANCEL.text(lang))}</button>
            </form>
            """.trimIndent()
        return PageLayout.render(lang, Msg.TERMS_TITLE.text(lang), body)
    }

    /**
     * The confirmation before a link from the account page goes to Google; [ticket] travels in the form, never in a log, and so
     * does [back], the phone app's way back (none from the web app).
     */
    fun link(
        lang: PageLang,
        csrf: CsrfToken,
        ticket: String,
        cancelUrl: String,
        back: AppReturn? = null,
    ): String {
        val body =
            """
            <p class="lead">${esc(Msg.LINK_LEAD.text(lang))}</p>
            <form method="post" action="$LINK_PATH">
              ${csrfField(csrf)}
              <input type="hidden" name="ticket" value="${esc(ticket)}">${returnFields(back)}
              <button class="btn-google" type="submit">$G_MARK<span>${esc(Msg.LINK_SUBMIT.text(lang))}</span></button>
            </form>
            <div class="divider"><a class="btn btn-secondary" href="${esc(cancelUrl)}">${esc(Msg.CANCEL.text(lang))}</a></div>
            """.trimIndent()
        return PageLayout.render(lang, Msg.LINK_TITLE.text(lang), body)
    }

    /**
     * The step before a re-authentication for account deletion goes to Google. Nothing is deleted here: the person comes back
     * to the account page and confirms the deletion there.
     */
    fun confirm(
        lang: PageLang,
        csrf: CsrfToken,
        ticket: String,
        cancelUrl: String,
        back: AppReturn? = null,
    ): String {
        val body =
            """
            <p class="lead">${esc(Msg.REAUTH_LEAD.text(lang))}</p>
            <form method="post" action="$CONFIRM_PATH">
              ${csrfField(csrf)}
              <input type="hidden" name="ticket" value="${esc(ticket)}">${returnFields(back)}
              <button class="btn-google" type="submit">$G_MARK<span>${esc(Msg.LINK_SUBMIT.text(lang))}</span></button>
            </form>
            <div class="divider"><a class="btn btn-secondary" href="${esc(cancelUrl)}">${esc(Msg.CANCEL.text(lang))}</a></div>
            """.trimIndent()
        return PageLayout.render(lang, Msg.REAUTH_TITLE.text(lang), body)
    }

    /** The phone app's way back as two hidden fields of the form; nothing for the web app. */
    private fun returnFields(back: AppReturn?): String =
        back?.let {
            """<input type="hidden" name="${AppReturn.RETURN_TO}" value="${esc(it.uri)}">""" +
                """<input type="hidden" name="${AppReturn.STATE}" value="${esc(it.state)}">"""
        } ?: ""

    /** A re-authentication ticket that is used, run out or replaced by a newer one. */
    fun confirmExpired(
        lang: PageLang,
        cancelUrl: String,
    ): String =
        PageLayout.render(
            lang,
            Msg.REAUTH_TITLE.text(lang),
            """
            ${alert(lang, Msg.REAUTH_EXPIRED.text(lang))}
            <a class="btn btn-secondary" href="${esc(cancelUrl)}">${esc(Msg.CANCEL.text(lang))}</a>
            """.trimIndent(),
        )

    /** A link ticket that is used, run out, or belongs to another account. */
    fun linkExpired(
        lang: PageLang,
        cancelUrl: String,
    ): String =
        PageLayout.render(
            lang,
            Msg.LINK_TITLE.text(lang),
            """
            ${alert(lang, Msg.LINK_EXPIRED.text(lang))}
            <a class="btn btn-secondary" href="${esc(cancelUrl)}">${esc(Msg.CANCEL.text(lang))}</a>
            """.trimIndent(),
        )
}
