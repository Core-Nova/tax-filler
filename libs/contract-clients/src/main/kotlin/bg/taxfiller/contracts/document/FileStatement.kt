// GENERATED from contracts/openapi/document.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.document

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** `FileStatement` of contracts/openapi/document.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class FileStatement(
    val fileId: UUID,
    val importedAt: Instant,
    val format: String,
    val parserVersion: String,
    val skippedPending: Int? = null,
    val statements: List<BankStatement>,
)
