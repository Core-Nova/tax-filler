package bg.taxfiller.insights.model

import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.StreamSpec

/** Feature flags read through the shared flag client (libs/flags). [firmId] is the targeting key, [roles] the firm roles. */
fun interface FeatureFlags {
    fun enabled(
        key: String,
        firmId: String?,
        roles: Set<String>,
    ): Boolean

    companion object {
        /** The flag the whole service sits behind; off, every `/v1` route answers 404. */
        const val INSIGHTS = "firm.insights"
    }
}

/** One subject the read models are fed from: its stream and the handler that applies its events. */
data class Subscription(
    val stream: StreamSpec,
    val subject: String,
    /** The durable consumer's name (asyncapi: `insights-<producer>-<event>`). */
    val durable: String,
    val handler: (Event) -> Unit,
)

/**
 * Reads every message a stream still holds on one subject, oldest first, and hands each to the handler; answers how
 * many it read. The rebuild runs the read models' handlers over the streams with it.
 */
fun interface StreamReplay {
    fun replay(subscription: Subscription): Int
}
