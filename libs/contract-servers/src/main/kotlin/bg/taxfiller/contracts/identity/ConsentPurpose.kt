// GENERATED from contracts/openapi/identity.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.identity

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.time.LocalDate

/** `ConsentPurpose` of contracts/openapi/identity.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class ConsentPurpose(
    val purpose: String,
    val currentVersion: String,
    val required: Boolean,
    val withdrawable: Boolean,
    val status: String,
    val version: String?,
    val decidedAt: Instant?,
    val channel: String?,
    val requiresAcceptance: Boolean,
    val document: String?,
    val effectiveDate: LocalDate?,
    val material: Boolean,
    val changes: Map<String, String>,
    val appliesOn: LocalDate? = null,
)
