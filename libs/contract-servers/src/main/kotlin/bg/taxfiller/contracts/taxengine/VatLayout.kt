// GENERATED from contracts/openapi/tax-engine.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `VatLayout` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class VatLayout(
    val taxYear: Int,
    val currency: String,
    val packVersion: String,
    val packChecksum: String,
    val firstPeriod: String,
    val lastPeriod: String,
    val sales: List<VatColumn>,
    val purchases: List<VatColumn>,
    val documentTypes: List<VatDocumentType>,
    val operationKinds: List<VatOperationKind>,
    val cells: List<VatCellLayout>,
    val rates: List<VatRate>,
    val registrationKinds: List<VatCode>,
    val expenseKinds: List<VatCode>,
    val noVatReasons: List<VatCode>,
    val rules: List<VatRule>,
    val verify: List<VatNote>,
)
