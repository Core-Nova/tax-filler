package bg.taxfiller.web

import ch.qos.logback.classic.pattern.ClassicConverter
import ch.qos.logback.classic.spi.ILoggingEvent

/**
 * Last line of defence against personal data in logs. Code must not log personal data in the
 * first place; this masks what slips through: personal numbers, IBANs, emails, bearer tokens.
 */
object Redactor {
    private val TOKEN = Regex("\\beyJ[A-Za-z0-9_-]{8,}\\.[A-Za-z0-9_-]{8,}\\.[A-Za-z0-9_-]*")
    private val BEARER = Regex("(?i)(bearer\\s+)[A-Za-z0-9._~+/=-]{8,}")
    private val IBAN = Regex("\\b[A-Z]{2}[0-9]{2}(?:\\s?[A-Z0-9]{4}){2,7}(?:\\s?[A-Z0-9]{1,4})?\\b")
    private val EMAIL = Regex("\\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}\\b")

    // ten digits standing alone: EGN or foreigner number. Digits inside a longer identifier
    // (a UUID, a hex id) are left alone so request ids stay searchable.
    private val PERSONAL_NUMBER = Regex("(?<![0-9A-Za-z-])[0-9]{10}(?![0-9A-Za-z])")

    fun redact(text: String): String =
        text
            .replace(TOKEN, "[token]")
            .replace(BEARER, "$1[token]")
            .replace(IBAN, "[iban]")
            .replace(EMAIL, "[email]")
            .replace(PERSONAL_NUMBER, "[personal-number]")
}

/** Logback converter: use `%rmsg` instead of `%msg` in the pattern (see logback-spring.xml). */
class RedactingMessageConverter : ClassicConverter() {
    override fun convert(event: ILoggingEvent): String = Redactor.redact(event.formattedMessage)
}
