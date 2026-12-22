// GENERATED from contracts/openapi/practice.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.practice

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate
import java.util.UUID

/** `LeadData` of contracts/openapi/practice.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class LeadData(
    val name: String,
    val kind: String,
    val contactName: String? = null,
    val email: String? = null,
    val phone: String? = null,
    val referralSource: String? = null,
    val referralNote: String? = null,
    val ownerId: UUID? = null,
    val nextStepOn: LocalDate? = null,
    val nextStep: String? = null,
    val lostReason: String? = null,
    val clientId: UUID? = null,
    val origin: LeadDataOrigin? = null,
)
