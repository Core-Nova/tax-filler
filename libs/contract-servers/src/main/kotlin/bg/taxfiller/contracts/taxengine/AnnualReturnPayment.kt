// GENERATED from contracts/openapi/tax-engine.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate

/** `AnnualReturnPayment` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class AnnualReturnPayment(
    val payee: Map<String, String>,
    val iban: String,
    val paymentCode: String,
    val due: LocalDate,
    val discount: PaymentDiscount?,
    val refundText: Map<String, String>,
    val verify: Boolean,
)
