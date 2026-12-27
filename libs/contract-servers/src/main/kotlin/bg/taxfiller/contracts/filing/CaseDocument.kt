// GENERATED from contracts/openapi/filing.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.filing

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** `CaseDocument` of contracts/openapi/filing.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class CaseDocument(
    val documentId: UUID,
    val docType: String? = null,
    val source: String,
    val status: String,
    val warnings: List<Warning>,
    val at: Instant,
    val label: String? = null,
    val placedType: String? = null,
    val outsideReturn: Boolean? = null,
)
