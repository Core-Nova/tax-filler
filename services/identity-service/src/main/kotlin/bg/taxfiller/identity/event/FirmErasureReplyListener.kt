package bg.taxfiller.identity.event

import bg.taxfiller.identity.service.FirmErasureProgressService
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.FirmErasureAnswered
import bg.taxfiller.messaging.FirmErasureCompleted
import com.fasterxml.jackson.databind.ObjectMapper

/** Reads what the services answer and confirm (V48). What cannot be read throws, and is delivered again. */
class FirmErasureReplyListener(
    private val json: ObjectMapper,
    private val progress: FirmErasureProgressService,
) {
    fun onAnswered(event: Event) = progress.answered(json.readValue(event.data, FirmErasureAnswered::class.java))

    fun onCompleted(event: Event) = progress.confirmed(json.readValue(event.data, FirmErasureCompleted::class.java))
}
