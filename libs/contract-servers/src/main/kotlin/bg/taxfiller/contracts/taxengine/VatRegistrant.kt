// GENERATED from contracts/openapi/tax-engine.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate

/** `VatRegistrant` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class VatRegistrant(
    val vatNumber: String,
    val identifier: String? = null,
    val name: String,
    val address: String? = null,
    val declarant: VatDeclarant? = null,
    val branches: List<VatBranch>? = null,
    val coefficient: String? = null,
    val registrationKind: String? = null,
    val registeredFrom: LocalDate? = null,
    val registeredTo: LocalDate? = null,
    val cashAccounting: Boolean? = null,
)
