// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.util.UUID

/** `PayrollPersonData` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PayrollPersonData(
    val entityId: UUID,
    val clientId: UUID,
    val firstName: String,
    val middleName: String?,
    val lastName: String,
    val birthGroup: String,
    val identifierKind: String?,
    val identifierMasked: String?,
    val reducedCapacity: Boolean,
    val pensioner: Boolean,
    val pensionByChoice: Boolean,
    val notes: String?,
)
