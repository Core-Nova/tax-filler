// GENERATED from contracts/openapi/filing.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.filing

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** `FilingExportCasesItemDocumentsItem` of contracts/openapi/filing.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class FilingExportCasesItemDocumentsItem(
    val documentId: UUID? = null,
    val docType: String? = null,
    val source: String? = null,
    val confirmedAt: Instant? = null,
    val fields: Map<String, Any?>? = null,
)
