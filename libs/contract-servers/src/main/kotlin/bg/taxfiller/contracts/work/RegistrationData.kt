// GENERATED from contracts/openapi/work.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.work

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate
import java.util.UUID

/** `RegistrationData` of contracts/openapi/work.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class RegistrationData(
    val kind: String,
    val title: String? = null,
    val clientId: UUID,
    val entityId: UUID? = null,
    val assigneeId: UUID? = null,
    val jobId: UUID? = null,
    val eventDate: LocalDate? = null,
    val channel: String? = null,
    val documents: List<RegistrationDocument>? = null,
    val note: String? = null,
    val form: String? = null,
    val authority: String? = null,
    val due: LocalDate? = null,
    val fee: RegistrationDataFee? = null,
    val feeVerify: Boolean? = null,
    val signedOn: LocalDate? = null,
    val incomingNumber: String? = null,
    val filedOn: LocalDate? = null,
    val expectedOn: LocalDate? = null,
    val instructionsDue: LocalDate? = null,
    val enteredOn: LocalDate? = null,
    val entryNumber: String? = null,
    val refusedOn: LocalDate? = null,
    val followUps: List<RegistrationDataFollowUpsItem>? = null,
)
