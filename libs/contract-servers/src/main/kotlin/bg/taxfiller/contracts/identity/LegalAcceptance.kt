// GENERATED from contracts/openapi/identity.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.identity

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.time.LocalDate

/** `LegalAcceptance` of contracts/openapi/identity.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class LegalAcceptance(
    val document: String,
    val currentVersion: String,
    val effectiveDate: LocalDate?,
    val appliesOn: LocalDate?,
    val material: Boolean,
    val changes: Map<String, String>,
    val acceptedVersion: String?,
    val acceptedAt: Instant?,
    val acceptedBy: String?,
    val requiresAcceptance: Boolean,
)
