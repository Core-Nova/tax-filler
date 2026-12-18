// GENERATED from contracts/openapi/identity.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.identity

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.util.UUID

/** `Firm` of contracts/openapi/identity.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class Firm(
    val id: UUID,
    val name: String,
    val defaultLanguage: String,
    val timezone: String,
    val mailDomain: String?,
    val version: Int,
)
