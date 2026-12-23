// GENERATED from contracts/openapi/billing.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.billing

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.util.UUID

/** `PaymentRefundInput` of contracts/openapi/billing.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PaymentRefundInput(
    val paymentId: UUID,
    val amount: Money,
)
