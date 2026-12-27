// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.util.UUID

/** `PayrollPersonCreate` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PayrollPersonCreate(
    val entityId: UUID,
    val firstName: String,
    val middleName: String? = null,
    val lastName: String,
    val birthGroup: String,
    val identifierKind: String? = null,
    val identifier: String? = null,
    val reducedCapacity: Boolean? = null,
    val pensioner: Boolean? = null,
    val pensionByChoice: Boolean? = null,
    val notes: String? = null,
)
