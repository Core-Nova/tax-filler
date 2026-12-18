// GENERATED from contracts/openapi/filing.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.filing

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant

/** `FilingExportCasesItemComputation` of contracts/openapi/filing.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class FilingExportCasesItemComputation(
    val caseVersion: Int? = null,
    val rulePackVersion: String? = null,
    val computedAt: Instant? = null,
    val result: Map<String, Any?>? = null,
)
