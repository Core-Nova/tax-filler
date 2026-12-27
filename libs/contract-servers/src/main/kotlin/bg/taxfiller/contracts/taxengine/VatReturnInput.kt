// GENERATED from contracts/openapi/tax-engine.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate

/** `VatReturnInput` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class VatReturnInput(
    val period: String,
    val asOf: LocalDate? = null,
    val registrant: VatRegistrant,
    val sales: List<VatLedgerRow>,
    val purchases: List<VatLedgerRow>,
    val vies: List<VatViesRow>? = null,
    val callOff: List<VatCallOffRow>? = null,
    val options: VatReturnOptions? = null,
    val earlierDocuments: List<VatEarlierDocument>? = null,
)
