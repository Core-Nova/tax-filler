// GENERATED from contracts/openapi/insights.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.insights

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.math.BigDecimal
import java.util.UUID

/** `SearchHit` of contracts/openapi/insights.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class SearchHit(
    val type: String,
    val id: UUID,
    val label: String,
    val clientId: UUID? = null,
    val state: String? = null,
    val rank: BigDecimal? = null,
)
