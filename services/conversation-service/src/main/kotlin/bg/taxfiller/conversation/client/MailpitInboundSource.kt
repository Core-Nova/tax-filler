package bg.taxfiller.conversation.client

import bg.taxfiller.conversation.model.InboundMailSource
import bg.taxfiller.conversation.model.RawMail
import com.fasterxml.jackson.databind.JsonNode
import org.springframework.http.MediaType
import org.springframework.web.client.RestClient

/**
 * [InboundMailSource] over Mailpit's HTTP API (development, AF14): the newest messages (`GET /api/v1/messages`), only
 * those with a recipient on the firm mail domain (Mailpit also holds every other service's mail, which is left alone),
 * each fetched raw (`GET /api/v1/message/{ID}/raw`) and deleted once taken (`DELETE /api/v1/messages`). Errors
 * propagate: the poller logs a code and tries again on its next tick.
 */
class MailpitInboundSource(
    private val mailpitUrl: String,
    private val domain: String,
) : InboundMailSource {
    private val http = RestClient.create()

    override fun fetch(limit: Int): List<RawMail> {
        val page =
            http
                .get()
                .uri("${base()}/api/v1/messages?limit={limit}", limit)
                .retrieve()
                .body(JsonNode::class.java) ?: return emptyList()
        return page
            .path("messages")
            .filter { forFirm(it) }
            .mapNotNull { summary ->
                val id = summary.path("ID").asText()
                http
                    .get()
                    .uri("${base()}/api/v1/message/{id}/raw", id)
                    .retrieve()
                    .body(ByteArray::class.java)
                    ?.let { RawMail(id, it) }
            }
    }

    override fun ack(sourceIds: List<String>) {
        if (sourceIds.isEmpty()) return
        http
            .method(org.springframework.http.HttpMethod.DELETE)
            .uri("${base()}/api/v1/messages")
            .contentType(MediaType.APPLICATION_JSON)
            .body(mapOf("IDs" to sourceIds))
            .retrieve()
            .toBodilessEntity()
    }

    private fun forFirm(summary: JsonNode): Boolean =
        listOf("To", "Cc", "Bcc").any { field ->
            summary.path(field).any {
                it
                    .path("Address")
                    .asText()
                    .substringAfterLast('@')
                    .equals(domain, ignoreCase = true)
            }
        }

    private fun base(): String = mailpitUrl.trimEnd('/')
}
