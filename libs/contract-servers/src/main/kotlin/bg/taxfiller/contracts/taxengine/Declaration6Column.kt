// GENERATED from contracts/openapi/tax-engine.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate

/** `Declaration6Column` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class Declaration6Column(
    val paymentKind: String,
    val period: String,
    val amounts: Map<String, String>,
    val date: LocalDate,
    val correction: String? = null,
    val accepted: Map<String, String>? = null,
)
