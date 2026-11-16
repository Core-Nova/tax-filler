package bg.taxfiller.messaging

import java.time.Duration

/** The `flags.changed` event: admin-service publishes it after a flag change so readers refresh at once. */
object FlagsContract {
    const val STREAM = "FLAGS"
    const val CHANGED = "flags.changed"
    val RETENTION: Duration = Duration.ofHours(24)

    val streamSpec = StreamSpec(STREAM, listOf("flags.>"), RETENTION)
}

/** Payload of `flags.changed`: which flag changed where, and the store revision after the change. Never a value. */
data class FlagsChanged(
    val flagKey: String,
    val environment: String,
    val revision: Long,
)
