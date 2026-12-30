// GENERATED from contracts/openapi/compliance.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.compliance

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** `AmlDocumentRef` of contracts/openapi/compliance.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class AmlDocumentRef(
    val documentId: UUID,
    val kind: String,
    val addedAt: Instant? = null,
    val expiresOn: LocalDate? = null,
    val supersededAt: Instant? = null,
    val supersededBy: String? = null,
)
