package bg.taxfiller.conversation.client

import bg.taxfiller.contracts.practice.GetClientGroupApi
import bg.taxfiller.contracts.practice.GetEntityApi
import bg.taxfiller.conversation.model.ClientNames
import org.springframework.web.client.RestClientException
import java.util.UUID

/**
 * [ClientNames] from practice-service's own read routes (`GET /v1/clients/{id}`, `GET /v1/entities/{id}`: the generated
 * [GetClientGroupApi] and [GetEntityApi], F02a) with the caller's token forwarded, so practice decides who may read them
 * (another firm's or a restricted client's is 404 there). A name practice does not give (refused, not found, down, an
 * answer not of the contract's shape, no token) is left out: its placeholder stays for the author, and the mail cannot
 * be sent until it is filled. The names are used for the response's text only, never kept apart.
 */
class HttpClientNames(
    private val clients: GetClientGroupApi,
    private val entities: GetEntityApi,
) : ClientNames {
    override fun names(
        clientId: UUID,
        entityId: UUID?,
        bearerToken: String?,
    ): Map<String, String> {
        val token = bearerToken ?: return emptyMap()
        val names = mutableMapOf<String, String>()
        nameOf { clients.getClientGroup(clientId, token).data.name }?.let { names[CLIENT] = it }
        entityId?.let { id -> nameOf { entities.getEntity(id, token).data.name }?.let { names[ENTITY] = it } }
        return names
    }

    private fun nameOf(read: () -> String): String? =
        try {
            read().takeIf { it.isNotBlank() }
        } catch (_: RestClientException) {
            null
        }

    companion object {
        const val CLIENT = "client"
        const val ENTITY = "entity"
    }
}
