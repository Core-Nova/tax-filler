package bg.taxfiller.notification.client

import bg.taxfiller.notification.model.OutgoingEmail
import org.slf4j.LoggerFactory
import java.util.UUID

/** Delivers nothing; for tests and for running without a mail server. Logs that a message went by, nothing about it. */
class LogOnlyEmailSender : EmailSender {
    private val log = LoggerFactory.getLogger(LogOnlyEmailSender::class.java)

    @Suppress("UNUSED_PARAMETER")
    override fun send(email: OutgoingEmail): String {
        val id = "log-" + UUID.randomUUID()
        log.info("log-only sender accepted a message providerId={}", id)
        return id
    }
}
