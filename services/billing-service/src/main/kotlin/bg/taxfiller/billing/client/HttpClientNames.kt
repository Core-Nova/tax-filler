package bg.taxfiller.billing.client

import bg.taxfiller.billing.model.ClientNames
import bg.taxfiller.contracts.practice.GetClientGroupApi
import bg.taxfiller.contracts.practice.GetEntityApi
import org.springframework.web.client.RestClientException
import java.util.UUID

/**
 * [ClientNames] from practice-service's own read routes (`GET /v1/clients/{id}`, `GET /v1/entities/{id}`: the generated
 * [GetClientGroupApi] and [GetEntityApi], call map `billing-client-names`) with the caller's token forwarded, so
 * practice decides who may read them. A name practice does not give (refused, not found, down, an answer not of the
 * contract's shape, no token) is left out: the matcher then has only the invoice number to go by. Names are compared
 * in memory and never kept or logged.
 */
class HttpClientNames(
    private val clients: GetClientGroupApi,
    private val entities: GetEntityApi,
) : ClientNames {
    override fun names(
        clientId: UUID,
        entityId: UUID?,
        bearerToken: String?,
    ): List<String> {
        val token = bearerToken ?: return emptyList()
        val group = nameOf { clients.getClientGroup(clientId, token).data.name }
        val entity = entityId?.let { id -> nameOf { entities.getEntity(id, token).data.name } }
        return listOfNotNull(group, entity)
    }

    private fun nameOf(read: () -> String): String? =
        try {
            read().takeIf { it.isNotBlank() }
        } catch (_: RestClientException) {
            null
        }
}
