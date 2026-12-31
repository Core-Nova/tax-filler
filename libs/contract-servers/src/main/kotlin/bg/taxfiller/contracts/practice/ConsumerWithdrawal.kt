// GENERATED from contracts/openapi/practice.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.practice

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.time.LocalDate

/** `ConsumerWithdrawal` of contracts/openapi/practice.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class ConsumerWithdrawal(
    val receivedAt: Instant,
    val statementVersion: String,
    val consumerName: String,
    val lines: List<ConsumerWithdrawalLine>,
    val payable: Money?,
    val notOwed: Money?,
    val refundBy: LocalDate,
    val settled: Boolean,
)
