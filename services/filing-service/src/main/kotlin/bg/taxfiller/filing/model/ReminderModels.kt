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
