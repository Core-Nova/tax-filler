// GENERATED from contracts/openapi/practice.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.practice

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `AcceptProposalRequest` of contracts/openapi/practice.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class AcceptProposalRequest(
    val consent: Boolean,
    val signerName: String,
    val contentHash: String,
    val ipHash: String? = null,
    val consumerInformationHash: String? = null,
    val expressRequest: ConsumerTextConsent? = null,
    val withdrawalAcknowledgement: ConsumerTextConsent? = null,
)
