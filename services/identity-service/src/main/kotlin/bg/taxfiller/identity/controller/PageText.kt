package bg.taxfiller.identity.controller

import jakarta.servlet.http.HttpServletRequest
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
 * Picks the language of a page: `?lang=` (remembered in the session, so the redirects and posts of one sign-in keep it),
 * then the remembered choice, then Accept-Language, then the configured default.
 */
@Component
class PageLanguages(
    props: bg.taxfiller.identity.IdentityProperties,
) {
    private val default = PageLang.of(props.defaultLocale) ?: PageLang.BG

    fun of(request: HttpServletRequest): PageLang {
        PageLang.of(request.getParameter(PARAM))?.let {
            request.getSession(true).setAttribute(ATTRIBUTE, it)
            return it
        }
        (request.getSession(false)?.getAttribute(ATTRIBUTE) as? PageLang)?.let { return it }
        // without the header the container reports the server's own locale, which says nothing about the visitor
        if (request.getHeader("Accept-Language").isNullOrBlank()) return default
        return request.locales
            .asSequence()
            .mapNotNull { PageLang.of(it.language) }
            .firstOrNull() ?: default
    }

    companion object {
        const val PARAM = "lang"
        private const val ATTRIBUTE = "taxfiller.page.lang"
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

    // One wording per failure that never says whether the address has an account (the lock and the unverified check run first)
    LOGIN_ERROR_CREDENTIALS("Имейлът или паролата не са верни.", "The email or the password is not right."),
    LOGIN_ERROR_LOCKED(
        "Имейлът или паролата не са верни, или акаунтът е заключен за малко след много опити. Опитай пак след 15 минути или смени паролата.",
        "The email or the password is not right, or the account is paused for a while after many tries. " +
            "Try again in 15 minutes or reset the password.",
    ),
    LOGIN_ERROR_UNVERIFIED(
        "Имейлът или паролата не са верни, или имейлът още не е потвърден. Провери пощата си за писмото с връзката.",
        "The email or the password is not right, or the email is not confirmed yet. Look for the confirmation message in your inbox.",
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
