// GENERATED from contracts/openapi/tax-engine.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate

/** `PayrollRegister` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PayrollRegister(
    val startedOn: LocalDate? = null,
    val endedOn: LocalDate? = null,
)
