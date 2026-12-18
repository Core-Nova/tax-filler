// GENERATED from contracts/openapi/practice.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.practice

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant

/** `Branding` of contracts/openapi/practice.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class Branding(
    val displayName: String? = null,
    val accentColour: String? = null,
    val onAccentColour: String? = null,
    val logo: BrandingLogo? = null,
    val version: Int,
    val updatedAt: Instant? = null,
)
