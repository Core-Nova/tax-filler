// GENERATED from contracts/openapi/filing.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.filing

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** `LinkCase` of contracts/openapi/filing.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class LinkCase(
    val caseId: UUID,
    val taxYear: Int,
    val country: String,
    val currency: String,
    val version: Int,
    val status: String,
    val preparedAt: Instant?,
    val preparationId: UUID?,
    val result: LinkResult?,
    val formRows: List<FormRow>,
)
