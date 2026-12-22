package bg.taxfiller.identity.controller

import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpSession
import org.springframework.security.web.savedrequest.SavedRequest
import org.springframework.stereotype.Component
import java.util.Locale

/** The two languages of the server-rendered pages. Bulgarian is the default. */
enum class PageLang(
    val tag: String,
) {
    BG("bg"),
    EN("en"),
    ;

    companion object {
        fun of(tag: String?): PageLang? = entries.firstOrNull { it.tag == tag?.trim()?.lowercase(Locale.ROOT) }
    }
}

/**
 * Picks the language of a page, first match wins:
 * 1. an explicit choice on the page (`?lang=`, the BG/EN switch), remembered in the session so the redirects and posts of
 *    one sign-in keep it;
 * 2. the OIDC `ui_locales` of the authorization request that sent the browser here (the language the app is in), read
 *    from the request Spring Security saved before the redirect to `/login`, and kept in the session for the pages that
 *    follow it (the code step) after the saved request is used up;
 * 3. Accept-Language;
 * 4. the configured default (Bulgarian).
 */
@Component
class PageLanguages(
    props: bg.taxfiller.identity.config.IdentityProperties,
) {
    private val default = PageLang.of(props.defaultLocale) ?: PageLang.BG

    fun of(request: HttpServletRequest): PageLang {
        PageLang.of(request.getParameter(PARAM))?.let {
            request.getSession(true).setAttribute(ATTRIBUTE, it)
            return it
        }
        val session = request.getSession(false)
        (session?.getAttribute(ATTRIBUTE) as? PageLang)?.let { return it }
        appLanguage(session)?.let { return it }
        return fromHeader(request)
    }

    /** The app's language from `ui_locales` (space-separated, preferred first) of the saved authorization request. */
    private fun appLanguage(session: HttpSession?): PageLang? {
        if (session == null) return null
        val saved = session.getAttribute(SAVED_REQUEST) as? SavedRequest
        // the saved request is the newest authorization request: it alone says what the app asks for now
        if (saved == null) return session.getAttribute(APP_ATTRIBUTE) as? PageLang
        val asked = saved.getParameterValues(UI_LOCALES)?.firstOrNull()?.let(::firstSupported)
        if (asked == null) session.removeAttribute(APP_ATTRIBUTE) else session.setAttribute(APP_ATTRIBUTE, asked)
        return asked
    }

    private fun fromHeader(request: HttpServletRequest): PageLang {
        // without the header the container reports the server's own locale, which says nothing about the visitor
        if (request.getHeader("Accept-Language").isNullOrBlank()) return default
        return request.locales
            .asSequence()
            .mapNotNull { PageLang.of(it.language) }
            .firstOrNull() ?: default
    }

    companion object {
        const val PARAM = "lang"

        /** The OIDC authorization request parameter (OpenID Connect Core 1.0, 3.1.2.1). */
        const val UI_LOCALES = "ui_locales"
        private const val ATTRIBUTE = "taxfiller.page.lang"
        private const val APP_ATTRIBUTE = "taxfiller.page.app-lang"

        /** Where `HttpSessionRequestCache` keeps the request it saved (its default attribute name). */
        private const val SAVED_REQUEST = "SPRING_SECURITY_SAVED_REQUEST"

        /** The first supported language of a `ui_locales` value such as `bg-BG en`; null when none is supported. */
        fun firstSupported(uiLocales: String): PageLang? =
            uiLocales
                .split(' ')
                .asSequence()
                .filter { it.isNotBlank() }
                .mapNotNull { PageLang.of(Locale.forLanguageTag(it).language) }
                .firstOrNull()
    }
}

/** Every sentence on the identity pages, in both languages. The guide's tone: "ти", short, no blame. */
enum class Msg(
    private val bg: String,
    private val en: String,
) {
    LANGUAGE("Език", "Language"),
    ERROR_LEAD("Грешка.", "Error."),

    LOGIN_TITLE("Вход", "Sign in"),
    LOGIN_HEADING("Здравей отново", "Welcome back"),
    LOGIN_LEAD("Влез, за да продължиш с декларацията си.", "Sign in to carry on with your tax return."),
    EMAIL("Имейл", "Email"),
    PASSWORD("Парола", "Password"),
    LOGIN_SUBMIT("Влез", "Sign in"),
    FORGOT_PASSWORD("Забравена парола?", "Forgot your password?"),
    NO_ACCOUNT("Нямаш акаунт?", "New here?"),
    CREATE_ACCOUNT("Създай акаунт", "Create an account"),
    SIGNED_OUT("Излезе от профила си.", "You have been signed out."),

    // One wording for a wrong password, an unknown address and a locked account, so no answer confirms an account; it names
    // the lock so that a locked owner still learns what to do
    LOGIN_ERROR_CREDENTIALS(
        "Имейлът или паролата не са верни, или акаунтът е заключен за малко след много опити. Опитай пак след 15 минути или смени паролата.",
        "The email or the password is not right, or the account is paused for a while after many tries. " +
            "Try again in 15 minutes or reset the password.",
    ),
    LOGIN_ERROR_UNVERIFIED(
        "Имейлът или паролата не са верни, или имейлът още не е потвърден. Провери пощата си за писмото с връзката.",
        "The email or the password is not right, or the email is not confirmed yet. Look for the confirmation message in your inbox.",
    ),

    // Sign in with Google (GS08). The button text follows Google's branding guidelines
    GOOGLE_SIGN_IN("Вход с Google", "Sign in with Google"),
    OR("или", "or"),
    GOOGLE_LINK_PENDING(
        "Вече има акаунт с имейла от Google. Влез веднъж с паролата му (и с кода, ако имаш втора стъпка), за да свържеш Google с него.",
        "There is already an account with the email from Google. Sign in to it once with its password (and the code, if it has " +
            "two-step verification) to link Google to it.",
    ),
    GOOGLE_ERROR_CANCELLED(
        "Входът с Google беше прекъснат. Опитай пак или влез с имейл и парола.",
        "Sign-in with Google was cancelled. Try again or sign in with email and password.",
    ),
    GOOGLE_ERROR_UNVERIFIED(
        "Google не потвърди имейла на този акаунт. Потвърди го в Google или влез с имейл и парола.",
        "Google has not confirmed the email of that account. Confirm it at Google or sign in with email and password.",
    ),
    GOOGLE_ERROR_UNAVAILABLE(
        "Google не отговаря в момента. Опитай пак след малко или влез с имейл и парола.",
        "Google is not answering right now. Try again in a moment or sign in with email and password.",
    ),
    GOOGLE_ERROR_FAILED("Входът с Google не успя. Опитай пак.", "Sign-in with Google did not work. Try again."),
    GOOGLE_ERROR_NOT_ALLOWED(
        "Този акаунт не може да влиза с Google. Влез с имейл и парола.",
        "This account cannot sign in with Google. Sign in with email and password.",
    ),
    GOOGLE_ERROR_IN_USE("Този акаунт в Google вече е свързан с друг акаунт.", "That Google account is already linked to another account."),
    GOOGLE_ERROR_ALREADY_LINKED(
        "Акаунтът с този имейл вече е свързан с друг акаунт в Google. Влез с него или с имейл и парола.",
        "The account with this email is already linked to another Google account. Sign in with that one or with email and password.",
    ),

    TERMS_TITLE("Създай акаунт с Google", "Create an account with Google"),
    TERMS_LEAD(
        "Ще създадем акаунт с имейла от Google. От Google взимаме само имейла, не паролата ти.",
        "We will create an account with the email from Google. We take only the email from Google, never your password.",
    ),
    TERMS_ACCEPT_BEFORE("Приемам ", "I accept the "),
    TERMS_LINK("Общите условия", "terms of service"),
    TERMS_AND(" и съм прочел(а) ", " and have read the "),
    PRIVACY_LINK("Политиката за поверителност", "privacy notice"),
    TERMS_SUBMIT("Създай акаунт", "Create account"),
    CANCEL("Откажи", "Cancel"),
    TERMS_REQUIRED("Нужно е да приемеш условията, за да създадем акаунта.", "You need to accept the terms to create the account."),

    LINK_TITLE("Свържи с Google", "Link Google"),
    LINK_LEAD(
        "Ще те пратим в Google. След това ще можеш да влизаш и с този акаунт в Google. Ще ти изпратим имейл за промяната.",
        "We will send you to Google. After that you can also sign in with that Google account. We will email you about the change.",
    ),
    LINK_SUBMIT("Продължи към Google", "Continue to Google"),
    LINK_EXPIRED(
        "Връзката не важи вече или е за друг акаунт. Започни отново от страницата за сигурност.",
        "This link no longer works or is for another account. Start again from the security page.",
    ),

    REAUTH_TITLE("Потвърди, че си ти", "Confirm it is you"),
    REAUTH_LEAD(
        "Преди да изтрием акаунта, влез отново с акаунта в Google, свързан с него. " +
            "След това ще се върнеш в профила, за да потвърдиш изтриването.",
        "Before we delete the account, sign in again with the Google account linked to it. " +
            "You will then go back to your account to confirm the deletion.",
    ),
    REAUTH_EXPIRED(
        "Връзката не важи вече. Започни отново от страницата на профила.",
        "This link no longer works. Start again from the account page.",
    ),

    LOGOUT_TITLE("Изход", "Sign out"),
    LOGOUT_LEAD("Искаш ли да излезеш от профила си?", "Do you want to sign out?"),
    LOGOUT_SUBMIT("Излез", "Sign out"),

    MFA_TITLE("Втора стъпка за вход", "Two-step verification"),
    MFA_LEAD(
        "Въведи 6-цифрения код от приложението за удостоверяване или един от кодовете си за възстановяване.",
        "Enter the 6-digit code from your authenticator app, or one of your recovery codes.",
    ),
    CODE("Код", "Code"),
    VERIFY("Провери", "Verify"),
    CONFIRM("Потвърди", "Confirm"),
    CODE_INVALID("Кодът не е верен.", "That code is not valid."),

    ENROL_TITLE("Настрой втората стъпка", "Set up two-step verification"),
    ENROL_LEAD(
        "Акаунтите с достъп до администрирането имат нужда от втора стъпка. Добави този акаунт в приложение за " +
            "удостоверяване (сканирай връзката като QR код или въведи ключа), после въведи кода, който приложението показва.",
        "Accounts with administrative access need a second step. Add this account to an authenticator app " +
            "(scan the link below as a QR code or type the key), then enter the code the app shows.",
    ),
    KEY("Ключ", "Key"),
    SETUP_LINK("Връзка за настройка", "Setup link"),

    RECOVERY_TITLE("Кодове за възстановяване", "Recovery codes"),
    RECOVERY_LEAD(
        "Запази ги на сигурно място. Всеки важи веднъж, ако загубиш приложението. Показват се само сега.",
        "Keep these recovery codes somewhere safe. Each works once if you lose your authenticator. They are shown only now.",
    ),
    RECOVERY_DONE("Запазих ги, продължи", "I saved them, continue"),

    LOCKED_TITLE("Твърде много опити", "Too many attempts"),
    LOCKED_LEAD(
        "Въведени са твърде много грешни кода. Опитай пак след няколко минути.",
        "Too many wrong codes. Try again in a few minutes.",
    ),
    ;

    fun text(lang: PageLang): String = if (lang == PageLang.BG) bg else en
}
