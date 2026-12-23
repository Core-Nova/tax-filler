// GENERATED from contracts/openapi/filing.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.filing

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.util.UUID

/** `ConfirmManyResult` of contracts/openapi/filing.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class ConfirmManyResult(
    val case: Case,
    val confirmed: List<UUID>,
    val alreadyConfirmed: List<UUID>,
    val waiting: List<UUID>,
    val refused: List<ConfirmManyResultRefusedItem>,
)
