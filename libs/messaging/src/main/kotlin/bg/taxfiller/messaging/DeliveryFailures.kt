package bg.taxfiller.messaging

import org.slf4j.LoggerFactory

/**
 * OP01c: what may be said about a failed delivery or publish, and nothing else: which part of the service failed
 * ([source]: `consumer` or `outbox`), its name (the durable consumer's name; `outbox` for the relay), the subject
 * (an event type, never an identifier) and the attempt or delivery count. Never the payload, a header or a message id.
 */
data class DeliveryFailure(
    val source: String,
    val name: String,
    val subject: String,
    val attempt: Long,
) {
    companion object {
        const val CONSUMER = "consumer"
        const val OUTBOX = "outbox"
    }
}

/**
 * The port through which this library hands an unexpected failure to an error tracker (libs/web wires the GlitchTip
 * reporter to it). `failed` is called once per failed delivery or failed publish and must not throw.
 */
fun interface DeliveryFailureReporter {
    fun failed(
        error: Throwable,
        failure: DeliveryFailure,
    )
}

/**
 * The process-wide reporter that consumers and the outbox relay use unless a test gives them another. It reports nothing
 * until an adapter is [install]ed; a reporter that throws is logged (class name only) and ignored, so a failing tracker
 * can never change how a message is acknowledged or retried.
 */
object DeliveryFailures : DeliveryFailureReporter {
    private val log = LoggerFactory.getLogger(DeliveryFailures::class.java)

    @Volatile private var delegate: DeliveryFailureReporter? = null

    fun install(reporter: DeliveryFailureReporter?) {
        delegate = reporter
    }

    override fun failed(
        error: Throwable,
        failure: DeliveryFailure,
    ) {
        val target = delegate ?: return
        runCatching { target.failed(error, failure) }
            .onFailure { log.warn("delivery failure report failed error={}", it.javaClass.simpleName) }
    }
}
