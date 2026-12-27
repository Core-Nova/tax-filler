// GENERATED from contracts/openapi/tax-engine.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate

/** `ObligationDate` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class ObligationDate(
    val ruleKey: String,
    val title: Map<String, String>,
    val period: String? = null,
    val due: LocalDate,
    val effectiveDue: LocalDate,
    val passed: Boolean,
    val optional: Boolean,
)
