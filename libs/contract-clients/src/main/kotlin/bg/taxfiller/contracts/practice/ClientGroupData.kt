// GENERATED from contracts/openapi/practice.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.practice

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate
import java.util.UUID

/** `ClientGroupData` of contracts/openapi/practice.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class ClientGroupData(
    val name: String,
    val kind: String,
    val since: Int? = null,
    val leadId: UUID? = null,
    val riskNote: String? = null,
    val referralSource: String? = null,
    val referralNote: String? = null,
    val handoverDate: LocalDate? = null,
    val restricted: Boolean? = null,
)
