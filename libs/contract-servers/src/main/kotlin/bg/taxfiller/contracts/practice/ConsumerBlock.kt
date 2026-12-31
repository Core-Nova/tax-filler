// GENERATED from contracts/openapi/practice.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.practice

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `ConsumerBlock` of contracts/openapi/practice.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class ConsumerBlock(
    val informationVersion: String,
    val informationHash: String,
    val text: LocalText,
    val trader: ConsumerTrader,
    val lines: List<ConsumerLine>,
    val total: Money?,
    val withdrawalDays: Int,
    val refundDays: Int,
    val expressRequest: ConsumerStatement,
    val withdrawalAcknowledgement: ConsumerStatement,
    val withdrawalStatement: ConsumerStatement,
    val modelForm: LocalText,
    val contract: ConsumerContract?,
)
