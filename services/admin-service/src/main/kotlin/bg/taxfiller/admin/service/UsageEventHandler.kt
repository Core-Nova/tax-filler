package bg.taxfiller.admin.service

import bg.taxfiller.admin.mapper.UsageEventMapper
import org.slf4j.LoggerFactory

/** Entry point for the consumers: one message in, at most one count out. Never logs the payload. */
class UsageEventHandler(
    private val mapper: UsageEventMapper,
    private val recorder: UsageRecorder,
) {
    private val log = LoggerFactory.getLogger(UsageEventHandler::class.java)

    /** Throws only when storing failed, so the message is redelivered. Another event of the stream passes in silence, a malformed one is dropped with a warning. */
    fun handle(
        subject: String,
        messageId: String?,
        data: ByteArray,
    ) {
        if (!mapper.counts(subject)) return
        val event = mapper.map(subject, messageId, data)
        if (event == null) {
            log.warn("usage event ignored, subject={} (malformed)", subject)
            return
        }
        if (!recorder.record(event)) log.debug("usage event seen before, subject={}", subject)
    }
}
