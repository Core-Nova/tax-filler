package bg.taxfiller.web.errors

/**
 * OP01c: reports an unexpected error (the shared problem handler's 500, a failed scheduled job) to GlitchTip. `report`
 * never throws and never blocks on the network: a failure to report cannot change a response.
 */
fun interface ErrorReporter {
    fun report(
        error: Throwable,
        context: ErrorContext,
    )
}

/** The default: no DSN, nothing initialised, no thread, no network call. */
object NoErrorReporter : ErrorReporter {
    override fun report(
        error: Throwable,
        context: ErrorContext,
    ) = Unit
}

/** The flag `ops.error_reporting`, read through the flag client at every report. */
fun interface ErrorReportingSwitch {
    fun enabled(): Boolean

    companion object {
        const val FLAG = "ops.error_reporting"

        /** A service without the flag client never reports. */
        val OFF = ErrorReportingSwitch { false }
    }
}

/** Sends one finished, scrubbed event body; answers false (never throws) when it could not be delivered. */
fun interface ErrorEventSender {
    fun send(body: String): Boolean
}

/** Hears why a report was dropped (`rate`, `queue`, `scrub`, `send`, `error`), never its content. */
fun interface DropListener {
    fun dropped(reason: String)
}
