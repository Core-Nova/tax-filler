package bg.taxfiller.compliance.model

import com.fasterxml.jackson.databind.node.ObjectNode
import java.time.Instant

/** An earlier review round of an AML file, opened for reading: [data] is the file as it stood when the round closed. */
data class AmlRound(
    val round: Int,
    val closedAt: Instant,
    val closedBy: String,
    val data: ObjectNode,
)
