// GENERATED from contracts/openapi/document.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.document

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.util.UUID

/** `FirmFileIngested` of contracts/openapi/document.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class FirmFileIngested(
    val fileId: UUID,
    val status: String,
    val clientId: UUID? = null,
    val mimeType: String,
    val sizeBytes: Int,
    val created: Boolean,
)
