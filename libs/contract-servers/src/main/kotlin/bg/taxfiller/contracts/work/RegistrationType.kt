// GENERATED from contracts/openapi/work.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.work

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `RegistrationType` of contracts/openapi/work.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class RegistrationType(
    val key: String,
    val group: String,
    val name: RegistrationText,
    val authority: String,
    val form: String? = null,
    val serviceKey: String,
    val newEntity: Boolean,
    val event: RegistrationText,
    val term: RegistrationTerm? = null,
    val fee: RegistrationTypeFee? = null,
    val answerDays: Int? = null,
    val note: RegistrationText? = null,
    val checks: List<RegistrationText>,
    val documents: List<RegistrationTypeDocumentsItem>,
    val followUps: List<RegistrationTypeFollowUpsItem>,
)
