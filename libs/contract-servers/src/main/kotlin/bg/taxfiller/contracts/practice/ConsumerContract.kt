// GENERATED from contracts/openapi/practice.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.practice

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.time.LocalDate

/** `ConsumerContract` of contracts/openapi/practice.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class ConsumerContract(
    val concludedAt: Instant,
    val withdrawalEndsAt: Instant,
    val lastDay: LocalDate,
    val earlyStart: Boolean,
    val startsAt: Instant,
    val started: Boolean,
    val canWithdraw: Boolean,
    val withdrawal: ConsumerWithdrawal?,
)
