// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate
import java.util.UUID

/** `VatPostingRequest` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class VatPostingRequest(
    val documentId: UUID,
    val documentVersion: Int,
    val kind: String,
    val side: String,
    val documentNumber: String,
    val documentDate: LocalDate,
    val taxEventDate: LocalDate? = null,
    val partner: VatPostingPartner,
    val subject: String? = null,
    val supply: String? = null,
    val privateUse: Boolean? = null,
    val operationKind: String? = null,
    val credit: String? = null,
    val expenseKind: String? = null,
    val lines: List<VatPostingLine>,
    val protocolNumber: String? = null,
    val protocolDate: LocalDate? = null,
    val dryRun: Boolean? = null,
)
