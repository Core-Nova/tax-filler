package bg.taxfiller.notification.client

import bg.taxfiller.notification.model.OutgoingEmail
import org.slf4j.LoggerFactory
import java.time.Duration

/** Waits between attempts; replaced in tests so they do not sleep. */
fun interface Sleeper {
    fun sleep(duration: Duration)
}

/** Retries a failing [delegate] with doubling waits, then lets the last failure through. */
class RetryingEmailSender(
    private val delegate: EmailSender,
    private val attempts: Int,
    private val firstDelay: Duration,
    private val sleeper: Sleeper,
) : EmailSender {
    private val log = LoggerFactory.getLogger(RetryingEmailSender::class.java)

    init {
        require(attempts >= 1) { "at least one attempt" }
    }

    override fun send(email: OutgoingEmail): String {
        var delay = firstDelay
        var attempt = 1
        while (true) {
            try {
                return delegate.send(email)
            } catch (e: Exception) {
                // the exception text can contain the address, so only its class is logged
                log.warn("email send attempt {} of {} failed: {}", attempt, attempts, e.javaClass.simpleName)
                if (attempt >= attempts) throw e
            }
            sleeper.sleep(delay)
            delay = delay.multipliedBy(2)
            attempt += 1
        }
    }
}
