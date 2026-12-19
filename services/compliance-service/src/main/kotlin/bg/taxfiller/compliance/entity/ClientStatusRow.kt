package bg.taxfiller.compliance.entity

import java.time.Instant

/** A client group's status as practice-service last reported it, and when (the event time of that change). */
data class ClientStatusRow(
    val status: String,
    val since: Instant,
)
