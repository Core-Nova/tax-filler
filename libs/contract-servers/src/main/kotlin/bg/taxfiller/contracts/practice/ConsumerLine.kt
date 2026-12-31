// GENERATED from contracts/openapi/practice.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.practice

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate

/** `ConsumerLine` of contracts/openapi/practice.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class ConsumerLine(
    val index: Int,
    val serviceKey: String,
    val name: String,
    val description: String?,
    val entityName: String?,
    val from: LocalDate?,
    val to: LocalDate?,
    val period: String?,
    val recurrence: String,
    val basis: String,
    val price: Money,
    val vatRate: String?,
    val priceTerms: LocalText?,
)
