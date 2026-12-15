package bg.taxfiller.filing.model

/** The reminder e-mails filing-service asks notification-service for: the template, the log key and the short reason code. */
enum class ReminderKind(
    val template: String,
    val reason: String,
) {
    DOCUMENT_READY("document_ready", "document.waiting"),
    RETURN_UNFINISHED_FIRST("return_unfinished", "return.unfinished_3d"),
    RETURN_UNFINISHED_SECOND("return_unfinished", "return.unfinished_10d"),
    ;

    /** The key in `reminder_log`. */
    val key: String get() = name.lowercase()
}

/** A case that has been idle: its id, owner and the time of its last change. */
data class IdleCase(
    val caseId: java.util.UUID,
    val taxpayerId: java.util.UUID,
    val lastActivity: java.time.Instant,
)

/** An open case and its owner, for the reminders that count days to the filing deadline. */
data class OpenCase(
    val caseId: java.util.UUID,
    val taxpayerId: java.util.UUID,
    val taxYear: Int,
)

/**
 * Where the filing deadline of a tax year comes from. The date is rule pack data of tax-engine, never a constant of this
 * service. Null means the engine has no deadline for the year; [DeadlineUnavailableException] means it could not be asked.
 */
interface DeadlineSource {
    fun filingDeadline(taxYear: Int): java.time.LocalDate?
}

/** The deadline could not be read (engine away, no token, unreadable answer). Carries a code, no data. */
class DeadlineUnavailableException(
    val code: String,
) : RuntimeException(code)

/** A bearer token for filing-service itself (no user is present when a timer runs). */
interface ServiceTokenSource {
    fun token(): String
}
