// GENERATED from contracts/openapi/work.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.work

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate
import java.util.UUID

/** `RegistrationDocument` of contracts/openapi/work.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class RegistrationDocument(
    val title: String,
    val docType: String? = null,
    val notarised: Boolean? = null,
    val optional: Boolean? = null,
    val receivedOn: LocalDate? = null,
    val documentId: UUID? = null,
)
